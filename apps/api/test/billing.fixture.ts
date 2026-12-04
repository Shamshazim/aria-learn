import { createBillingRuntime, type BillingRuntime } from '@/billing/billing.runtime';
import type { BillingConfig } from '@/config/billing';
import type { uuidGenerator } from '@/lib/ids';
import { createLogger } from '@/lib/logger';
import type { EmailSender } from '@/notifications/email.port';

import type { TestDatabase } from './db.harness';

/** X-02: the real billing runtime over the test database, when a test asks for one. */
export function billingFor(
  parts: Readonly<{
    database: TestDatabase;
    ids: typeof uuidGenerator;
    clock: Readonly<{ now(): Date }>;
    billing?: BillingConfig;
    email?: EmailSender;
  }>,
): BillingRuntime | undefined {
  return parts.billing === undefined
    ? undefined
    : createBillingRuntime({
        pool: parts.database.pool,
        config: parts.billing,
        clock: parts.clock,
        ids: parts.ids,
        ...(parts.email === undefined
          ? {}
          : { notify: { email: parts.email, logger: createLogger({ level: 'silent' }) } }),
      });
}
