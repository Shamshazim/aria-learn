import { createHmac } from 'node:crypto';

import { describe, expect, it, vi } from 'vitest';

import { createStripeProvider } from '@/billing/adapters/stripe.adapter';
import { PaymentProviderError } from '@/billing/payment-provider.port';

const CONFIG = {
  secretKey: 'sk_test_abcdefghij',
  webhookSecret: 'whsec_testsecret123',
  prices: { monthly: 'price_monthly1', yearly: 'price_yearly1' },
  returnUrl: 'https://parents.aria.test/billing',
  consentCheckCents: 50,
};
const NOW = new Date('2026-12-01T10:00:00.000Z');
const SECONDS = NOW.getTime() / 1_000;

function signed(body: string, timestamp = SECONDS, secret = CONFIG.webhookSecret): string {
  const digest = createHmac('sha256', secret)
    .update(`${String(timestamp)}.${body}`)
    .digest('hex');
  return `t=${String(timestamp)},v1=${digest}`;
}

/** The adapter sends a string body; anything else is a test failure, not a stringification. */
function formOf(init: RequestInit | undefined): string {
  if (typeof init?.body !== 'string') throw new Error('expected a form-encoded string body');
  return init.body;
}

const provider = (fetcher: typeof fetch = vi.fn()) => createStripeProvider(CONFIG, fetcher);

function stripeEvent(type: string, object: Record<string, unknown>): Buffer {
  return Buffer.from(
    JSON.stringify({ id: `evt_${type}`, type, created: SECONDS, data: { object } }),
  );
}

describe('Stripe webhook signatures (X-02)', () => {
  const body = '{"id":"evt_1","type":"invoice.paid"}';

  it('accepts a body Stripe signed, recently', () => {
    expect(provider().verifyWebhook(Buffer.from(body), signed(body), NOW)).toBe(true);
  });

  it('accepts any one valid signature among several, as during a secret rotation', () => {
    const header = `${signed(body)},v1=${'0'.repeat(64)}`;
    expect(provider().verifyWebhook(Buffer.from(body), header, NOW)).toBe(true);
  });

  it('rejects a tampered payload, a wrong secret, a stale timestamp and a missing header', () => {
    const verify = (raw: string, header: string | null) =>
      provider().verifyWebhook(Buffer.from(raw), header, NOW);
    expect(verify(body.replace('paid', 'pa1d'), signed(body))).toBe(false);
    expect(verify(body, signed(body, SECONDS, 'whsec_someoneelse'))).toBe(false);
    expect(verify(body, signed(body, SECONDS - 6 * 60))).toBe(false);
    expect(verify(body, null)).toBe(false);
    expect(verify(body, 'garbage')).toBe(false);
  });
});

describe('Stripe events, normalised (X-02)', () => {
  it('reads a completed checkout, naming the parent and the plan', () => {
    const parsed = provider().parseEvent(
      stripeEvent('checkout.session.completed', {
        client_reference_id: 'parent-1',
        customer: 'cus_1',
        subscription: 'sub_1',
        metadata: { plan: 'yearly' },
        customer_details: { email: 'grown.up@example.test', address: { line1: '1 Road' } },
      }),
    );
    expect(parsed).toMatchObject({
      kind: 'checkout_completed',
      parentId: 'parent-1',
      customerId: 'cus_1',
      subscriptionId: 'sub_1',
      plan: 'yearly',
      at: NOW,
    });
    // The parent's email and address stop at the adapter.
    expect(JSON.stringify(parsed)).not.toMatch(/grown\.up|1 Road/u);
  });

  it('reads a subscription update in the newer shape, period end on the first item', () => {
    const parsed = provider().parseEvent(
      stripeEvent('customer.subscription.updated', {
        id: 'sub_1',
        customer: 'cus_1',
        status: 'past_due',
        cancel_at_period_end: true,
        metadata: { parent_id: 'parent-1' },
        items: {
          data: [{ price: { id: 'price_monthly1' }, current_period_end: SECONDS + 86_400 }],
        },
      }),
    );
    expect(parsed).toMatchObject({
      kind: 'subscription_updated',
      subscriptionId: 'sub_1',
      parentId: 'parent-1',
      plan: 'monthly',
      status: 'past_due',
      cancelAtPeriodEnd: true,
      currentPeriodEnd: new Date(NOW.getTime() + 86_400_000),
    });
  });

  it.each([
    ['invoice.paid', 'payment_succeeded'],
    ['invoice.payment_failed', 'payment_failed'],
    ['customer.subscription.deleted', 'subscription_deleted'],
  ] as const)('maps %s to %s', (type, kind) => {
    expect(provider().parseEvent(stripeEvent(type, { customer: 'cus_1' }))?.kind).toBe(kind);
  });

  it('ends access only for a charge refunded in full, never for a partial refund', () => {
    const refund = (refunded: boolean) =>
      provider().parseEvent(
        stripeEvent('charge.refunded', {
          customer: 'cus_1',
          amount: 1_299,
          amount_refunded: refunded ? 1_299 : 300,
          refunded,
        }),
      );

    expect(refund(true)?.kind).toBe('refunded');
    expect(refund(false)).toBeNull();
  });

  it('cannot name the family from a dispute, which carries no customer (known gap)', () => {
    // A real Stripe Dispute: the charge and payment intent, but no customer or metadata.
    const event = provider().parseEvent(
      stripeEvent('charge.dispute.created', { id: 'dp_1', charge: 'ch_1', payment_intent: 'pi_1' }),
    );

    expect(event).toMatchObject({ kind: 'refunded', customerId: null, parentId: null });
  });

  it('finds an invoice’s subscription under `parent` in newer API versions', () => {
    const parsed = provider().parseEvent(
      stripeEvent('invoice.paid', {
        customer: 'cus_1',
        parent: { subscription_details: { subscription: 'sub_9' } },
        lines: { data: [{ period: { end: SECONDS + 60 } }] },
      }),
    );
    expect(parsed).toMatchObject({
      subscriptionId: 'sub_9',
      currentPeriodEnd: new Date(NOW.getTime() + 60_000),
    });
  });

  it('ignores an event kind billing has no use for', () => {
    expect(provider().parseEvent(stripeEvent('customer.created', { id: 'cus_1' }))).toBeNull();
  });
});

describe('Stripe checkout and portal (X-02)', () => {
  it('asks for a subscription checkout for this parent and plan', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValue(
        new Response(JSON.stringify({ url: 'https://checkout.stripe.test/c/1' }), { status: 200 }),
      );
    await expect(
      provider(fetcher).createCheckout({ parentId: 'parent-1', plan: 'monthly', customerId: null }),
    ).resolves.toEqual({ url: 'https://checkout.stripe.test/c/1' });

    const [url, init] = fetcher.mock.calls[0] ?? [];
    expect(url).toBe('https://api.stripe.com/v1/checkout/sessions');
    expect(new Headers(init?.headers).get('authorization')).toBe('Bearer sk_test_abcdefghij');
    const form = new URLSearchParams(formOf(init));
    expect(Object.fromEntries(form)).toMatchObject({
      mode: 'subscription',
      'line_items[0][price]': 'price_monthly1',
      client_reference_id: 'parent-1',
      'subscription_data[metadata][parent_id]': 'parent-1',
      success_url: 'https://parents.aria.test/billing?checkout=success',
    });
    expect(form.has('customer')).toBe(false);
  });

  it('opens the portal for a customer, back to the billing page', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValue(
        new Response(JSON.stringify({ url: 'https://billing.stripe.test/p/1' }), { status: 200 }),
      );
    await provider(fetcher).createPortal({ customerId: 'cus_1' });

    const [url, init] = fetcher.mock.calls[0] ?? [];
    expect(url).toBe('https://api.stripe.com/v1/billing_portal/sessions');
    expect(Object.fromEntries(new URLSearchParams(formOf(init)))).toEqual({
      customer: 'cus_1',
      return_url: 'https://parents.aria.test/billing',
    });
  });

  it('fails with the status only, never Stripe’s body, and on an outage', async () => {
    const refusing = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ error: { message: 'No such customer: parent-1' } }), {
        status: 400,
      }),
    );
    const error = await provider(refusing)
      .createPortal({ customerId: 'cus_1' })
      .catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(PaymentProviderError);
    expect(String(error)).not.toContain('parent-1');

    const down = vi.fn<typeof fetch>().mockRejectedValue(new TypeError('fetch failed'));
    await expect(provider(down).createPortal({ customerId: 'cus_1' })).rejects.toBeInstanceOf(
      PaymentProviderError,
    );
  });
});

describe('the consent card check (P0-28)', () => {
  it('asks for a one-off 50¢ payment carrying the parent and the disclosure they accepted', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ url: 'https://checkout.stripe.test/c/consent' }), {
        status: 200,
      }),
    );
    await provider(fetcher).createConsentCheck({ parentId: 'parent-1', disclosureVersion: 'cd-1' });

    const [, init] = fetcher.mock.calls[0] ?? [];
    expect(Object.fromEntries(new URLSearchParams(formOf(init)))).toMatchObject({
      mode: 'payment',
      'line_items[0][price_data][unit_amount]': '50',
      'line_items[0][price_data][currency]': 'usd',
      'metadata[purpose]': 'consent',
      'metadata[parent_id]': 'parent-1',
      'metadata[disclosure_version]': 'cd-1',
      success_url: 'https://parents.aria.test/parent?consent=done',
    });
  });

  it('refunds with an idempotency key, so a retried webhook refunds once', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValue(
        new Response(JSON.stringify({ id: 're_1', status: 'succeeded' }), { status: 200 }),
      );
    await provider(fetcher).refund({ paymentId: 'pi_1', key: 'consent-refund-evt_1' });

    const [url, init] = fetcher.mock.calls[0] ?? [];
    expect(url).toBe('https://api.stripe.com/v1/refunds');
    expect(new Headers(init?.headers).get('idempotency-key')).toBe('consent-refund-evt_1');
    expect(new URLSearchParams(formOf(init)).get('payment_intent')).toBe('pi_1');
  });

  it('counts a charge Stripe says is already refunded as refunded, for a retry after 24 hours', async () => {
    const answer = (code: string) =>
      vi.fn<typeof fetch>().mockResolvedValue(
        new Response(JSON.stringify({ error: { code, message: 'pi_1 parent-1' } }), {
          status: 400,
        }),
      );

    await expect(
      provider(answer('charge_already_refunded')).refund({ paymentId: 'pi_1', key: 'k' }),
    ).resolves.toBeUndefined();
    await expect(
      provider(answer('resource_missing')).refund({ paymentId: 'pi_1', key: 'k' }),
    ).rejects.toThrow(PaymentProviderError);
  });

  it('reads a paid consent checkout as consent, and an unpaid one as nothing', () => {
    const paid = provider().parseEvent(
      stripeEvent('checkout.session.completed', {
        payment_status: 'paid',
        payment_intent: 'pi_1',
        client_reference_id: 'parent-1',
        metadata: { purpose: 'consent', parent_id: 'parent-1', disclosure_version: 'cd-1' },
        customer_details: { email: 'grown.up@example.test' },
      }),
    );
    expect(paid).toMatchObject({
      kind: 'consent_verified',
      parentId: 'parent-1',
      paymentId: 'pi_1',
      disclosureVersion: 'cd-1',
    });
    expect(JSON.stringify(paid)).not.toContain('grown.up');

    const unpaid = provider().parseEvent(
      stripeEvent('checkout.session.completed', {
        payment_status: 'unpaid',
        payment_intent: 'pi_1',
        metadata: { purpose: 'consent', parent_id: 'parent-1', disclosure_version: 'cd-1' },
      }),
    );
    expect(unpaid).toBeNull();
  });
});
