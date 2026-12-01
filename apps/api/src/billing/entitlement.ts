import type { Entitlement, Subscription } from '@/billing/billing.types';

const DAY_MS = 24 * 60 * 60 * 1_000;

/**
 * Whether a family's children may start a session now (X-02). Pure; the server decides it on
 * every arrival and session start, and the client's idea of a plan is never asked.
 *
 * Generous at every edge the ticket names: a failed payment keeps sessions running through the
 * grace period, and a cancellation keeps full access until the period the parent paid for ends.
 */
export function entitlementOf(
  subscription: Subscription,
  now: Date,
  graceDays: number,
): Entitlement {
  const at = now.getTime();
  const until = (date: Date | null) => date !== null && at < date.getTime();
  switch (subscription.status) {
    case 'trialing':
      return until(subscription.trialEndsAt) ? allow('trial') : deny('trial_ended');
    case 'active':
      if (subscription.canceledAt !== null) {
        return until(subscription.currentPeriodEnd)
          ? allow('canceled_until_period_end')
          : deny('canceled');
      }
      return allow('paid');
    case 'past_due': {
      const since = subscription.pastDueSince ?? now;
      const graceUntil = new Date(since.getTime() + graceDays * DAY_MS);
      return until(graceUntil)
        ? { entitled: true, reason: 'grace', graceUntil }
        : deny('payment_failed');
    }
    case 'canceled':
      return until(subscription.currentPeriodEnd)
        ? allow('canceled_until_period_end')
        : deny('canceled');
    case 'expired':
      return deny('expired');
  }
}

function allow(reason: Entitlement['reason']): Entitlement {
  return { entitled: true, reason, graceUntil: null };
}

function deny(reason: Entitlement['reason']): Entitlement {
  return { entitled: false, reason, graceUntil: null };
}
