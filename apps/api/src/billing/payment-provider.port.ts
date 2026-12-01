import type { BillingEvent, PaidPlan } from '@/billing/billing.types';

/**
 * What the product needs from a payment provider (X-02), and nothing of how a provider says it.
 * One adapter implements it (`adapters/stripe.adapter.ts`); a second would be a new file, not a
 * change anywhere else.
 */
export type PaymentProvider = Readonly<{
  name: string;
  /** A hosted checkout page for this parent and plan. The parent id rides along as a reference. */
  createCheckout(
    input: Readonly<{ parentId: string; plan: PaidPlan; customerId: string | null }>,
  ): Promise<Readonly<{ url: string }>>;
  /** The provider's own page for changing plan, card, or cancelling. */
  createPortal(input: Readonly<{ customerId: string }>): Promise<Readonly<{ url: string }>>;
  /** Whether this body was signed by the provider, recently. A tampered byte fails it. */
  verifyWebhook(rawBody: Buffer, signature: string | null, now: Date): boolean;
  /** The event, normalised; `null` for a kind billing has no use for. Never throws on those. */
  parseEvent(rawBody: Buffer): BillingEvent | null;
}>;

/** The provider did not answer, or answered with an error. Nothing has been written. */
export class PaymentProviderError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'PaymentProviderError';
  }
}
