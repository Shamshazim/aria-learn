import type { BillingEvent, Subscription } from '@/billing/billing.types';
import { runQuery } from '@/db/run-query';
import type { Queryable } from '@/db/types';
import { toSubscription, type SubscriptionRow } from '@/mappers/subscription.mapper';

/**
 * A family's subscription and the provider events behind it (X-02, migration 034).
 *
 * One row per parent. The webhook path takes the row `FOR UPDATE` inside its transaction, so
 * two webhooks about one family are applied one after the other, never interleaved.
 */
const COLUMNS = `id, parent_id, provider, provider_customer_id, provider_subscription_id, plan,
  status, child_limit, trial_ends_at, current_period_end, past_due_since, canceled_at,
  provider_event_at`;

export type NewTrial = Readonly<{
  id: string;
  parentId: string;
  provider: string;
  childLimit: number;
  trialEndsAt: Date;
  at: Date;
}>;

export type SubscriptionRepository = Readonly<{
  withDb(db: Queryable): SubscriptionRepository;
  findByParent(parentId: string): Promise<Subscription | null>;
  /** The parent's row, locked for the rest of the transaction. */
  lockByParent(parentId: string): Promise<Subscription | null>;
  /** Locked, found by the provider's ids: later webhooks name a subscription, not a parent. */
  lockByProviderIds(
    subscriptionId: string | null,
    customerId: string | null,
  ): Promise<Subscription | null>;
  /**
   * The trial, if this parent has no row yet. Safe to race: the loser's insert does nothing
   * and both read back the one row that exists.
   */
  ensureTrial(input: NewTrial): Promise<Subscription>;
  save(subscription: Subscription, at: Date): Promise<void>;
  /** False when this provider event was already stored: a replay, applied once only. */
  recordEvent(
    input: Readonly<{
      id: string;
      subscriptionId: string | null;
      event: BillingEvent;
      receivedAt: Date;
    }>,
  ): Promise<boolean>;
}>;

const SQL = {
  findByParent: `SELECT ${COLUMNS} FROM subscription WHERE parent_id = $1`,
  lockByParent: `SELECT ${COLUMNS} FROM subscription WHERE parent_id = $1 FOR UPDATE`,
  lockByProviderIds: `SELECT ${COLUMNS} FROM subscription
                      WHERE ($1::text IS NOT NULL AND provider_subscription_id = $1)
                         OR ($2::text IS NOT NULL AND provider_customer_id = $2)
                      ORDER BY (provider_subscription_id = $1) DESC NULLS LAST
                      LIMIT 1
                      FOR UPDATE`,
  insertTrial: `INSERT INTO subscription
                  (id, parent_id, provider, plan, status, child_limit, trial_ends_at,
                   created_at, updated_at)
                VALUES ($1, $2, $3, 'trial', 'trialing', $4, $5, $6, $6)
                ON CONFLICT (parent_id) DO NOTHING`,
  save: `UPDATE subscription SET
           provider_customer_id = $2, provider_subscription_id = $3, plan = $4, status = $5,
           trial_ends_at = $6, current_period_end = $7, past_due_since = $8, canceled_at = $9,
           provider_event_at = $10, updated_at = $11
         WHERE id = $1`,
  recordEvent: `INSERT INTO subscription_event
                  (id, subscription_id, provider_event_id, kind, payload, received_at)
                VALUES ($1, $2, $3, $4, $5, $6)
                ON CONFLICT (provider_event_id) DO NOTHING`,
};

export function createSubscriptionRepository(db: Queryable): SubscriptionRepository {
  const one = async (operation: string, sql: string, params: readonly unknown[]) => {
    const { rows } = await runQuery<SubscriptionRow>({ db, operation, sql, params: [...params] });
    const row = rows[0];
    return row === undefined ? null : toSubscription(row);
  };
  const write = async (operation: string, sql: string, params: readonly unknown[]) => {
    const { rowCount } = await runQuery({ db, operation, sql, params: [...params] });
    return rowCount ?? 0;
  };
  return {
    withDb: (next) => createSubscriptionRepository(next),
    findByParent: (parentId) => one('subscription.findByParent', SQL.findByParent, [parentId]),
    lockByParent: (parentId) => one('subscription.lockByParent', SQL.lockByParent, [parentId]),
    lockByProviderIds: (subscriptionId, customerId) =>
      one('subscription.lockByProviderIds', SQL.lockByProviderIds, [subscriptionId, customerId]),
    ensureTrial: async (input) => {
      await write('subscription.insertTrial', SQL.insertTrial, [
        input.id,
        input.parentId,
        input.provider,
        input.childLimit,
        input.trialEndsAt,
        input.at,
      ]);
      const row = await one('subscription.findByParent', SQL.findByParent, [input.parentId]);
      if (row === null) throw new Error('subscription.ensureTrial found no row after inserting');
      return row;
    },
    save: async (subscription, at) => {
      await write('subscription.save', SQL.save, [
        subscription.id,
        subscription.providerCustomerId,
        subscription.providerSubscriptionId,
        subscription.plan,
        subscription.status,
        subscription.trialEndsAt,
        subscription.currentPeriodEnd,
        subscription.pastDueSince,
        subscription.canceledAt,
        subscription.providerEventAt,
        at,
      ]);
    },
    recordEvent: async ({ id, subscriptionId, event, receivedAt }) =>
      (await write('subscription.recordEvent', SQL.recordEvent, [
        id,
        subscriptionId,
        event.id,
        event.kind,
        JSON.stringify(event),
        receivedAt,
      ])) > 0,
  };
}
