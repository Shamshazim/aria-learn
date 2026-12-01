import type { Plan, Subscription, SubscriptionStatus } from '@/billing/billing.types';

import { unmappableRow } from './row';

/** `subscription` rows (migration 034), mapped field by field like every other table. */
export type SubscriptionRow = {
  id: string;
  parent_id: string;
  provider: string;
  provider_customer_id: string | null;
  provider_subscription_id: string | null;
  plan: string;
  status: string;
  child_limit: number;
  trial_ends_at: Date | null;
  current_period_end: Date | null;
  past_due_since: Date | null;
  canceled_at: Date | null;
  provider_event_at: Date | null;
};

const PLANS: readonly string[] = ['trial', 'monthly', 'yearly'] satisfies Plan[];
const STATUSES: readonly string[] = [
  'trialing',
  'active',
  'past_due',
  'canceled',
  'expired',
] satisfies SubscriptionStatus[];

export function toSubscription(row: SubscriptionRow): Subscription {
  if (!isPlan(row.plan)) throw unmappableRow('subscription', 'plan', row.id);
  if (!isStatus(row.status)) throw unmappableRow('subscription', 'status', row.id);
  return {
    id: row.id,
    parentId: row.parent_id,
    provider: row.provider,
    providerCustomerId: row.provider_customer_id,
    providerSubscriptionId: row.provider_subscription_id,
    plan: row.plan,
    status: row.status,
    childLimit: row.child_limit,
    trialEndsAt: row.trial_ends_at,
    currentPeriodEnd: row.current_period_end,
    pastDueSince: row.past_due_since,
    canceledAt: row.canceled_at,
    providerEventAt: row.provider_event_at,
  };
}

function isPlan(value: string): value is Plan {
  return PLANS.includes(value);
}

function isStatus(value: string): value is SubscriptionStatus {
  return STATUSES.includes(value);
}
