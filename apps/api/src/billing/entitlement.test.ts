import { describe, expect, it } from 'vitest';

import { at, trial } from '@/billing/__fixtures__/billing.fixture';
import { entitlementOf } from '@/billing/entitlement';

const GRACE_DAYS = 7;

describe('entitlement', () => {
  it('lets a trial in until it ends, and not after', () => {
    expect(entitlementOf(trial(), at(13), GRACE_DAYS)).toMatchObject({
      entitled: true,
      reason: 'trial',
    });
    expect(entitlementOf(trial(), at(14), GRACE_DAYS)).toMatchObject({
      entitled: false,
      reason: 'trial_ended',
    });
  });

  it('lets a paid family in', () => {
    const paid = trial({ plan: 'monthly', status: 'active', currentPeriodEnd: at(30) });
    expect(entitlementOf(paid, at(20), GRACE_DAYS)).toMatchObject({
      entitled: true,
      reason: 'paid',
    });
  });

  it('keeps sessions running through the grace period after a failed payment, then stops', () => {
    const late = trial({ plan: 'monthly', status: 'past_due', pastDueSince: at(30) });
    expect(entitlementOf(late, at(36), GRACE_DAYS)).toEqual({
      entitled: true,
      reason: 'grace',
      graceUntil: at(37),
    });
    expect(entitlementOf(late, at(37), GRACE_DAYS)).toMatchObject({
      entitled: false,
      reason: 'payment_failed',
    });
  });

  it('keeps full access to the end of a cancelled period, then stops', () => {
    const cancelling = trial({
      plan: 'yearly',
      status: 'active',
      canceledAt: at(10),
      currentPeriodEnd: at(365),
    });
    expect(entitlementOf(cancelling, at(364), GRACE_DAYS).entitled).toBe(true);
    expect(entitlementOf(cancelling, at(365), GRACE_DAYS)).toMatchObject({
      entitled: false,
      reason: 'canceled',
    });

    const deleted = trial({ plan: 'yearly', status: 'canceled', currentPeriodEnd: at(365) });
    expect(entitlementOf(deleted, at(100), GRACE_DAYS).reason).toBe('canceled_until_period_end');
  });

  it('refuses an expired subscription', () => {
    expect(entitlementOf(trial({ status: 'expired' }), at(1), GRACE_DAYS)).toMatchObject({
      entitled: false,
      reason: 'expired',
    });
  });
});
