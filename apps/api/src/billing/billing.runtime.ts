import { createStripeProvider } from '@/billing/adapters/stripe.adapter';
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
import { requireChildRoom } from '@/middleware/require-child-room';
import { requireEntitlement } from '@/middleware/require-entitlement';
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
}): BillingRuntime {
  const students = createStudentRepository({ db: deps.pool, ids: deps.ids });
  const subscriptions = createSubscriptionService({
    pool: deps.pool,
    subscriptions: createSubscriptionRepository(deps.pool),
    provider:
      deps.config.stripe === undefined
        ? undefined
        : createStripeProvider(deps.config.stripe, deps.fetcher),
    config: deps.config,
    clock: deps.clock,
    ids: deps.ids,
  });
  return {
    subscriptions,
    entitle: requireEntitlement({ subscriptions }),
    childRoom: requireChildRoom({
      subscriptions,
      enforced: deps.config.enforced,
      childCount: async (parentId) => (await students.listByParentId(parentId)).length,
    }),
    controllers: createBillingControllers({ subscriptions }),
  };
}
