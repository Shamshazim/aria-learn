import type { BillingStatus, PaidPlan } from '@/features/account/api/account.api';

/**
 * The parent's words for the plan (X-02, `dev-docs/decisions/pricing.md`). The amounts are
 * shown here and charged by Stripe; `pricing.md` is where both are changed together.
 */
export const PLANS: Readonly<
  Record<PaidPlan, Readonly<{ title: string; price: string; note: string }>>
> = {
  monthly: { title: 'Monthly', price: '$12.99 a month', note: 'Cancel any time.' },
  yearly: { title: 'Yearly', price: '$99 a year', note: 'About 36% less than paying monthly.' },
};

export const PLAN_FACTS =
  'For your whole family: up to 3 children. No ads, and we never sell data.';

/** One sentence about where the family stands, and what (if anything) to do. */
export function statusLine(status: BillingStatus, now: Date): string {
  const date = (iso: string | null) =>
    iso === null
      ? ''
      : new Date(iso).toLocaleDateString(undefined, { month: 'long', day: 'numeric' });
  switch (status.reason) {
    case 'trial': {
      const days =
        status.trialEndsAt === null
          ? 0
          : Math.max(0, Math.ceil((Date.parse(status.trialEndsAt) - now.getTime()) / 86_400_000));
      return `Free trial: ${String(days)} ${days === 1 ? 'day' : 'days'} left, until ${date(status.trialEndsAt)}. No card needed.`;
    }
    case 'paid':
      return `${status.plan === 'yearly' ? 'Yearly' : 'Monthly'} plan, renews ${date(status.currentPeriodEnd)}.`;
    case 'grace':
      return `A payment did not go through. Lessons keep working until ${date(status.graceUntil)} — please update your card.`;
    case 'canceled_until_period_end':
      return `Cancelled. Lessons keep working until ${date(status.currentPeriodEnd)}, and nothing is deleted.`;
    case 'trial_ended':
      return 'The free trial has ended. Choose a plan to keep learning — nothing has been deleted.';
    case 'payment_failed':
      return 'A payment did not go through, so lessons are paused. Update your card to carry on.';
    case 'canceled':
    case 'expired':
      return 'The plan has ended. Choose a plan to start again — nothing has been deleted.';
    default:
      return 'Lessons are available.';
  }
}
