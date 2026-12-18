import type { AiConfig } from '@/ai/provider';
import { createBillingRuntime, type BillingRuntime } from '@/billing/billing.runtime';
import type { AppConfig } from '@/config';
import {
  createDisclosureControllers,
  type DisclosureControllers,
} from '@/controllers/disclosure.controller';
import type { Clock } from '@/lib/clock';
import type { IdGenerator } from '@/lib/ids';
import type { Logger } from '@/lib/logger';
import { createGmailSender } from '@/notifications/adapters/gmail.adapter';
import { createUnconfiguredSender } from '@/notifications/adapters/unconfigured.adapter';
import { buildCloudDisclosure } from '@/privacy/disclosure/cloud-disclosure';
import { createCloudDisclosureService } from '@/privacy/disclosure/cloud-disclosure.service';
import { createCloudDisclosureRepository } from '@/repositories/cloud-disclosure.repository';
import type { RouterDeps } from '@/routes';

import type { Pool } from 'pg';

/**
 * What a family's account adds around the tutor (X-02): the cloud disclosure a parent accepts,
 * and the plan that pays for it. Assembled here so the server wires one thing.
 */
export type AccountRuntime = Readonly<{
  billing: BillingRuntime;
  disclosure: DisclosureControllers;
  /** The parent routes, with the disclosure and the child limit in front of "add a child". */
  withParentGates(
    identity: NonNullable<RouterDeps['identity']>,
  ): NonNullable<RouterDeps['identity']>;
  routes(identity: RouterDeps['identity']): Pick<RouterDeps, 'billing' | 'disclosure'>;
}>;

export function createAccountRuntime(deps: {
  pool: Pool;
  config: AppConfig;
  aiConfig: AiConfig;
  clock: Clock;
  ids: IdGenerator;
  logger: Logger;
}): AccountRuntime {
  const gmail = deps.config.email.gmail;
  const email =
    gmail === undefined
      ? createUnconfiguredSender(deps.logger)
      : createGmailSender({ fromName: deps.config.email.fromName, gmail });
  const disclosures = createCloudDisclosureService({
    disclosure: buildCloudDisclosure({ ai: deps.aiConfig, app: deps.config }),
    repository: createCloudDisclosureRepository(deps.pool),
    clock: deps.clock,
  });
  const billing = createBillingRuntime({
    pool: deps.pool,
    config: deps.config.billing,
    clock: deps.clock,
    ids: deps.ids,
    disclosures,
    notify: { email, logger: deps.logger },
  });
  const disclosure = createDisclosureControllers({ disclosures });
  return {
    billing,
    disclosure,
    withParentGates: (identity) =>
      identity.parent === undefined
        ? identity
        : {
            ...identity,
            parent: { ...identity.parent, beforeAddChild: [disclosure.gate, billing.childLimit] },
          },
    routes: (identity) => {
      const parentAuth = identity?.parent?.parentAuth;
      return parentAuth === undefined
        ? {}
        : {
            billing: { parentAuth, controllers: billing.controllers },
            disclosure: { parentAuth, controllers: disclosure },
          };
    },
  };
}
