import type { BillingEvent } from '@/billing/billing.types';
import type { PaymentProvider } from '@/billing/payment-provider.port';
import { withTransaction } from '@/db/transaction';
import { ServiceUnavailableError } from '@/errors';
import type { Clock } from '@/lib/clock';
import type { IdGenerator } from '@/lib/ids';
import type { CloudDisclosureService } from '@/privacy/disclosure/cloud-disclosure.service';
import type { ConsentRecordRepository } from '@/repositories/consent-record.repository';
import type { SubscriptionRepository } from '@/repositories/subscription.repository';

import type { Pool } from 'pg';

/**
 * Verifiable parental consent by card check (P0-28, `dev-docs/decisions/pricing.md`).
 *
 * The parent makes a 50¢ card payment on Stripe's page; when Stripe's signed webhook says it
 * was paid, the payment is refunded and the consent is recorded — method `credit_card`, the
 * payment as its reference, the disclosure version they accepted. Nothing a browser sends can
 * record consent: only the verified webhook can.
 */
export type ConsentCheckService = Readonly<{
  /** Stripe's page for the card check. Refused until the current disclosure is accepted. */
  start(parentId: string): Promise<Readonly<{ url: string }>>;
  /** Called from the verified webhook for a `consent_verified` event. */
  apply(event: BillingEvent): Promise<'applied' | 'replayed'>;
}>;

export function createConsentCheckService(deps: {
  pool: Pool;
  provider: PaymentProvider | undefined;
  disclosures: CloudDisclosureService;
  consents: ConsentRecordRepository;
  subscriptions: SubscriptionRepository;
  clock: Clock;
  ids: IdGenerator;
}): ConsentCheckService {
  const provider = (): PaymentProvider => {
    if (deps.provider === undefined) {
      throw new ServiceUnavailableError('consent card check needs a payment provider');
    }
    return deps.provider;
  };
  return {
    start: async (parentId) => {
      // The consent record says which wording the parent was shown, so they must have
      // accepted the current one before there is a version to record.
      await deps.disclosures.requireAccepted(parentId);
      const { disclosure } = await deps.disclosures.statusFor(parentId);
      return provider().createConsentCheck({ parentId, disclosureVersion: disclosure.version });
    },
    apply: async (event) => {
      const { parentId, paymentId, disclosureVersion } = event;
      if (parentId === null || paymentId === undefined || disclosureVersion === undefined) {
        throw new Error('consent_verified event without its parent, payment or disclosure');
      }
      // First, and idempotent on the event: a retried webhook refunds once, and a refund that
      // fails leaves nothing recorded, so the retry tries both again.
      await provider().refund({ paymentId, key: `consent-refund-${event.id}` });
      return withTransaction(deps.pool, async (tx) => {
        const fresh = await deps.subscriptions.withDb(tx).recordEvent({
          id: deps.ids.next(),
          subscriptionId: null,
          event,
          receivedAt: deps.clock.now(),
        });
        if (!fresh) return 'replayed';
        await deps.consents.withDb(tx).insert({
          id: deps.ids.next(),
          parentId,
          method: 'credit_card',
          sourceReference: paymentId,
          disclosureVersion,
          at: deps.clock.now(),
        });
        return 'applied';
      });
    },
  };
}
