import { createStripeProvider } from '@/billing/adapters/stripe.adapter';
import { createConsentCheckService } from '@/billing/consent-check.service';
import {
  createSubscriptionService,
  type SubscriptionService,
} from '@/billing/subscription.service';
import type { BillingConfig } from '@/config/billing';
import {
  createBillingControllers,
  type BillingControllers,
} from '@/controllers/billing.controller';
import type { Clock } from '@/lib/clock';
import type { IdGenerator } from '@/lib/ids';
import type { Logger } from '@/lib/logger';
import { requireChildRoom } from '@/middleware/require-child-room';
import { requireEntitlement } from '@/middleware/require-entitlement';
import type { EmailSender } from '@/notifications/email.port';
import { createPaymentFailedNotifier } from '@/notifications/payment-failed.notifier';
import type { CloudDisclosureService } from '@/privacy/disclosure/cloud-disclosure.service';
import { createConsentRecordRepository } from '@/repositories/consent-record.repository';
import { createParentRepository } from '@/repositories/parent.repository';
import { createStudentRepository } from '@/repositories/student.repository';
import { createSubscriptionRepository } from '@/repositories/subscription.repository';

import type { RequestHandler } from 'express';
import type { Pool } from 'pg';

/**
 * Billing, assembled once at boot (X-02). Stripe is wired only where it is configured; without
 * it the service still answers entitlement (and, with `BILLING_ENFORCED` off, says yes), and
 * checkout, the portal and the webhook answer 503.
 */
export type BillingRuntime = Readonly<{
  subscriptions: SubscriptionService;
  entitle: RequestHandler;
  childRoom: RequestHandler;
  controllers: BillingControllers;
}>;

export function createBillingRuntime(deps: {
  pool: Pool;
  config: BillingConfig;
  clock: Clock;
  ids: IdGenerator;
  fetcher?: typeof globalThis.fetch;
  /** P0-28: with it, the card check for verifiable consent is wired; without, it answers 503. */
  disclosures?: CloudDisclosureService;
  /** X-02: how the parent is told, once, that a payment failed. */
  notify?: Readonly<{ email: EmailSender; logger: Pick<Logger, 'info' | 'warn' | 'error'> }>;
}): BillingRuntime {
  const students = createStudentRepository({ db: deps.pool, ids: deps.ids });
  const repository = createSubscriptionRepository(deps.pool);
  const provider =
    deps.config.stripe === undefined
      ? undefined
      : createStripeProvider(deps.config.stripe, deps.fetcher);
  const consentCheck = buildConsentCheck(deps, provider, repository);
  const onPaymentFailed = buildPaymentFailedNotifier(deps);
  const subscriptions = createSubscriptionService({
    pool: deps.pool,
    subscriptions: repository,
    provider,
    config: deps.config,
    clock: deps.clock,
    ids: deps.ids,
    ...(consentCheck === undefined ? {} : { consentCheck }),
    ...(onPaymentFailed === undefined ? {} : { onPaymentFailed }),
  });
  return {
    subscriptions,
    entitle: requireEntitlement({ subscriptions }),
    childRoom: requireChildRoom({
      subscriptions,
      enforced: deps.config.enforced,
      childCount: async (parentId) => (await students.listByParentId(parentId)).length,
    }),
    controllers: createBillingControllers({
      subscriptions,
      ...(consentCheck === undefined ? {} : { consentCheck }),
    }),
  };
}

type RuntimeDeps = Parameters<typeof createBillingRuntime>[0];

/** P0-28: the card check, where the disclosure service is there to say which version was shown. */
function buildConsentCheck(
  deps: RuntimeDeps,
  provider: ReturnType<typeof createStripeProvider> | undefined,
  repository: ReturnType<typeof createSubscriptionRepository>,
) {
  return deps.disclosures === undefined
    ? undefined
    : createConsentCheckService({
        pool: deps.pool,
        provider,
        disclosures: deps.disclosures,
        consents: createConsentRecordRepository(deps.pool),
        subscriptions: repository,
        clock: deps.clock,
        ids: deps.ids,
      });
}

/** X-02: the one email about a failed payment, where there is a billing page to point at. */
function buildPaymentFailedNotifier(deps: RuntimeDeps) {
  const stripe = deps.config.stripe;
  return deps.notify === undefined || stripe === undefined
    ? undefined
    : createPaymentFailedNotifier({
        email: deps.notify.email,
        parents: createParentRepository({ db: deps.pool, ids: deps.ids }),
        graceDays: deps.config.graceDays,
        billingUrl: stripe.returnUrl,
        logger: deps.notify.logger,
      });
}
