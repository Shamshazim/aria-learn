import { parseStripeEvent, verifyStripeSignature } from '@/billing/adapters/stripe-events';
import { PaymentProviderError, type PaymentProvider } from '@/billing/payment-provider.port';
import type { StripeConfig } from '@/config/billing';

/**
 * Stripe, behind the payment port (X-02, `pricing.md`). The only file that calls Stripe: its
 * HTTPS API, form-encoded, with the secret key as a bearer token. No SDK is added for two
 * calls and a signature check.
 */
const STRIPE_API = 'https://api.stripe.com/v1';
const TIMEOUT_MS = 10_000;

export function createStripeProvider(
  config: StripeConfig,
  fetcher: typeof globalThis.fetch = globalThis.fetch,
): PaymentProvider {
  const post = (path: string, form: Readonly<Record<string, string>>) =>
    stripePost(fetcher, config.secretKey, path, form);
  return {
    name: 'stripe',
    createCheckout: async ({ parentId, plan, customerId }) => {
      const url = await post('/checkout/sessions', {
        mode: 'subscription',
        'line_items[0][price]': config.prices[plan],
        'line_items[0][quantity]': '1',
        // Both, so the webhook can name the parent whichever object it carries.
        client_reference_id: parentId,
        'metadata[plan]': plan,
        'subscription_data[metadata][parent_id]': parentId,
        'subscription_data[metadata][plan]': plan,
        success_url: `${config.returnUrl}?checkout=success`,
        cancel_url: `${config.returnUrl}?checkout=cancelled`,
        ...(customerId === null ? {} : { customer: customerId }),
      });
      return { url };
    },
    createPortal: async ({ customerId }) => ({
      url: await post('/billing_portal/sessions', {
        customer: customerId,
        return_url: config.returnUrl,
      }),
    }),
    verifyWebhook: (rawBody, signature, now) =>
      verifyStripeSignature(rawBody, signature, config.webhookSecret, now),
    parseEvent: (rawBody) => parseStripeEvent(rawBody, config.prices),
  };
}

async function stripePost(
  fetcher: typeof globalThis.fetch,
  secretKey: string,
  path: string,
  form: Readonly<Record<string, string>>,
): Promise<string> {
  let response: Response;
  try {
    response = await fetcher(`${STRIPE_API}${path}`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${secretKey}`,
        'content-type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams(form).toString(),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (error) {
    throw new PaymentProviderError(`stripe ${path} unreachable`, { cause: error });
  }
  const body: unknown = await response.json().catch(() => null);
  const url = typeof body === 'object' && body !== null ? (body as { url?: unknown }).url : null;
  if (!response.ok || typeof url !== 'string') {
    // The status only: Stripe's error body can echo request fields back, the parent id among them.
    throw new PaymentProviderError(`stripe ${path} answered ${String(response.status)}`);
  }
  return url;
}
