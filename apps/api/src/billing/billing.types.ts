/**
 * The billing domain (X-02). Provider-neutral: Stripe's vocabulary stops at its adapter, and
 * everything past it speaks in these terms (`dev-docs/decisions/pricing.md`).
 */
export type Plan = 'trial' | 'monthly' | 'yearly';
export type PaidPlan = Exclude<Plan, 'trial'>;

export type SubscriptionStatus = 'trialing' | 'active' | 'past_due' | 'canceled' | 'expired';

export type Subscription = Readonly<{
  id: string;
  parentId: string;
  provider: string;
  providerCustomerId: string | null;
  providerSubscriptionId: string | null;
  plan: Plan;
  status: SubscriptionStatus;
  childLimit: number;
  trialEndsAt: Date | null;
  currentPeriodEnd: Date | null;
  /** When a payment first failed; the grace period runs from here. */
  pastDueSince: Date | null;
  canceledAt: Date | null;
  /** The provider's timestamp of the newest event applied, so a late, older one is ignored. */
  providerEventAt: Date | null;
}>;

/**
 * One provider event, normalised. This — never the provider's raw body, which carries the
 * parent's email and address — is what is stored and what the state machine reads.
 */
export type BillingEvent = Readonly<{
  /** The provider's event id: unique, so a replay is recognised. */
  id: string;
  /** The provider's own timestamp for the event. */
  at: Date;
  kind:
    | 'checkout_completed'
    | 'subscription_updated'
    | 'payment_succeeded'
    | 'payment_failed'
    | 'subscription_deleted'
    | 'refunded'
    /**
     * Not about a plan at all: the parent's card check for verifiable consent (P0-28) cleared.
     * The 50¢ is refunded and consent is recorded; no subscription changes.
     */
    | 'consent_verified';
  /** Which parent: set on checkout from the reference we gave the provider. */
  parentId: string | null;
  customerId: string | null;
  subscriptionId: string | null;
  plan: PaidPlan | null;
  /** The provider's subscription status, mapped; null where the event does not say. */
  status: SubscriptionStatus | null;
  currentPeriodEnd: Date | null;
  /** The parent asked to cancel; access continues to `currentPeriodEnd`. */
  cancelAtPeriodEnd: boolean;
  /** For `consent_verified`: the payment to refund, and the disclosure the parent was shown. */
  paymentId?: string;
  disclosureVersion?: string;
}>;

export type EntitlementReason =
  | 'trial'
  | 'paid'
  | 'grace'
  | 'canceled_until_period_end'
  | 'trial_ended'
  | 'payment_failed'
  | 'canceled'
  | 'expired'
  | 'billing_off';

export type Entitlement = Readonly<{
  entitled: boolean;
  reason: EntitlementReason;
  /** While a failed payment is being retried: the last moment sessions keep working. */
  graceUntil: Date | null;
}>;
