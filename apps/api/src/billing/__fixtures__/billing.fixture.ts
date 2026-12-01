import type { BillingEvent, Subscription } from '@/billing/billing.types';

/** A family two days into its trial, and events about it. Shared by the billing tests. */
export const T0 = new Date('2026-12-01T10:00:00.000Z');
export const DAY = 24 * 60 * 60 * 1_000;

export const at = (days: number): Date => new Date(T0.getTime() + days * DAY);

export function trial(overrides: Partial<Subscription> = {}): Subscription {
  return {
    id: 'sub-1',
    parentId: 'parent-1',
    provider: 'stripe',
    providerCustomerId: null,
    providerSubscriptionId: null,
    plan: 'trial',
    status: 'trialing',
    childLimit: 3,
    trialEndsAt: at(14),
    currentPeriodEnd: null,
    pastDueSince: null,
    canceledAt: null,
    providerEventAt: null,
    ...overrides,
  };
}

export function event(
  kind: BillingEvent['kind'],
  days: number,
  overrides: Partial<BillingEvent> = {},
): BillingEvent {
  return {
    id: `evt-${kind}-${String(days)}`,
    at: at(days),
    kind,
    parentId: null,
    customerId: 'cus_1',
    subscriptionId: 'sub_stripe_1',
    plan: null,
    status: null,
    currentPeriodEnd: null,
    cancelAtPeriodEnd: false,
    ...overrides,
  };
}
