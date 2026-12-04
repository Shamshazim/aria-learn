import type { BillingEvent, Subscription } from '@/billing/billing.types';

/**
 * What one provider event does to a subscription (X-02). Pure, so every transition, the replay
 * and the late arrival are tested without a database or a provider.
 *
 * `null` means "ignore it": an event older than the newest one already applied, which would
 * otherwise undo it. A replay of the *same* event never reaches here — the event id is unique
 * in `subscription_event`, and the insert is what refuses it.
 *
 *   trialing → active                    a checkout completes
 *   active   → past_due → active         a payment fails, then succeeds
 *   past_due → expired                   the provider gives up
 *   active   → active (canceledAt set)   the parent cancels; access runs to period end
 *   any      → canceled                  the provider deletes it, or a refund or chargeback
 */
export function applyEvent(current: Subscription, event: BillingEvent): Subscription | null {
  // A consent card check (P0-28) is not about a plan; it never changes one.
  if (event.kind === 'consent_verified') return null;
  if (current.providerEventAt !== null && event.at.getTime() < current.providerEventAt.getTime()) {
    return null;
  }
  const next = transition(current, { ...event, kind: event.kind });
  return { ...next, providerEventAt: event.at };
}

type PlanEvent = BillingEvent &
  Readonly<{ kind: Exclude<BillingEvent['kind'], 'consent_verified'> }>;

function transition(current: Subscription, event: PlanEvent): Subscription {
  const ids = {
    providerCustomerId: event.customerId ?? current.providerCustomerId,
    providerSubscriptionId: event.subscriptionId ?? current.providerSubscriptionId,
  };
  const period = event.currentPeriodEnd ?? current.currentPeriodEnd;
  switch (event.kind) {
    case 'checkout_completed':
    case 'payment_succeeded':
    case 'payment_failed':
      return payment(current, event, ids, period);
    case 'subscription_updated':
      return updated(current, event, ids, period);
    case 'subscription_deleted':
      return { ...current, ...ids, status: 'canceled', canceledAt: current.canceledAt ?? event.at };
    case 'refunded':
      // At once: the money went back, so the access it paid for ends now. Nothing is deleted.
      return {
        ...current,
        ...ids,
        status: 'canceled',
        canceledAt: current.canceledAt ?? event.at,
        currentPeriodEnd: event.at,
      };
  }
}

type Ids = Pick<Subscription, 'providerCustomerId' | 'providerSubscriptionId'>;

/** Money arriving or failing to: a checkout, a renewal, a declined card. */
function payment(
  current: Subscription,
  event: BillingEvent,
  ids: Ids,
  period: Date | null,
): Subscription {
  if (event.kind === 'payment_failed') {
    return {
      ...current,
      ...ids,
      status: 'past_due',
      pastDueSince: current.pastDueSince ?? event.at,
    };
  }
  const checkout = event.kind === 'checkout_completed';
  return {
    ...current,
    ...ids,
    plan: event.plan ?? (current.plan === 'trial' ? 'monthly' : current.plan),
    status: 'active',
    currentPeriodEnd: period,
    pastDueSince: null,
    canceledAt: checkout ? null : current.canceledAt,
  };
}

function updated(
  current: Subscription,
  event: BillingEvent,
  ids: Ids,
  period: Date | null,
): Subscription {
  const status = event.status ?? current.status;
  return {
    ...current,
    ...ids,
    plan: event.plan ?? current.plan,
    status,
    currentPeriodEnd: period,
    pastDueSince:
      status === 'past_due'
        ? (current.pastDueSince ?? event.at)
        : status === 'active'
          ? null
          : current.pastDueSince,
    // A cancellation the parent asked for, or took back before the period ended.
    canceledAt: event.cancelAtPeriodEnd
      ? (current.canceledAt ?? event.at)
      : status === 'active'
        ? null
        : current.canceledAt,
  };
}
