import { describe, expect, it } from 'vitest';

import { at, event, trial } from '@/billing/__fixtures__/billing.fixture';
import type { Subscription } from '@/billing/billing.types';
import { applyEvent } from '@/billing/subscription-machine';

/** X-02: "The state machine is unit tested for every transition including replay and
 * out-of-order events." */
function apply(current: Subscription, ...events: Parameters<typeof applyEvent>[1][]): Subscription {
  return events.reduce((state, next) => applyEvent(state, next) ?? state, current);
}

const paid = () =>
  apply(trial(), event('checkout_completed', 3, { plan: 'yearly', currentPeriodEnd: at(368) }));

describe('the subscription state machine', () => {
  it('trialing → active on checkout, with the plan and the provider ids', () => {
    expect(paid()).toMatchObject({
      plan: 'yearly',
      status: 'active',
      providerCustomerId: 'cus_1',
      providerSubscriptionId: 'sub_stripe_1',
      currentPeriodEnd: at(368),
      providerEventAt: at(3),
    });
  });

  it('active → past_due → active, the grace clock starting at the first failure', () => {
    const failing = apply(paid(), event('payment_failed', 30), event('payment_failed', 32));
    expect(failing).toMatchObject({ status: 'past_due', pastDueSince: at(30) });

    const recovered = apply(failing, event('payment_succeeded', 33, { currentPeriodEnd: at(398) }));
    expect(recovered).toMatchObject({
      status: 'active',
      pastDueSince: null,
      currentPeriodEnd: at(398),
    });
  });

  it('past_due → expired when the provider gives up', () => {
    const gaveUp = apply(
      paid(),
      event('payment_failed', 30),
      event('subscription_updated', 40, { status: 'expired' }),
    );
    expect(gaveUp.status).toBe('expired');
  });

  it('records a cancellation at period end without ending access, and takes it back', () => {
    const cancelled = apply(
      paid(),
      event('subscription_updated', 10, { status: 'active', cancelAtPeriodEnd: true }),
    );
    expect(cancelled).toMatchObject({ status: 'active', canceledAt: at(10) });

    const resumed = apply(cancelled, event('subscription_updated', 11, { status: 'active' }));
    expect(resumed.canceledAt).toBeNull();
  });

  it('any → canceled when the provider deletes the subscription', () => {
    expect(apply(paid(), event('subscription_deleted', 368)).status).toBe('canceled');
  });

  it('ends access at once on a refund or chargeback', () => {
    const refunded = apply(paid(), event('refunded', 5));
    expect(refunded).toMatchObject({
      status: 'canceled',
      canceledAt: at(5),
      currentPeriodEnd: at(5),
    });
  });

  it('ignores an event older than the newest one applied, so a late webhook cannot undo it', () => {
    const recovered = apply(paid(), event('payment_failed', 30), event('payment_succeeded', 33));
    expect(applyEvent(recovered, event('payment_failed', 31))).toBeNull();
  });

  it('gives the same result when the same event is applied twice', () => {
    const once = apply(paid(), event('payment_failed', 30));
    expect(apply(once, event('payment_failed', 30))).toEqual(once);
  });
});
