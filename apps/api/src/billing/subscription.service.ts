import type { Entitlement, PaidPlan, Subscription } from '@/billing/billing.types';
import type { ConsentCheckService } from '@/billing/consent-check.service';
import { entitlementOf } from '@/billing/entitlement';
import { PaymentProviderError, type PaymentProvider } from '@/billing/payment-provider.port';
import { applyEvent } from '@/billing/subscription-machine';
import type { BillingConfig } from '@/config/billing';
import { withTransaction } from '@/db/transaction';
import { ConflictError, ServiceUnavailableError, UnauthorizedError } from '@/errors';
import type { Clock } from '@/lib/clock';
import type { IdGenerator } from '@/lib/ids';
import type { SubscriptionRepository } from '@/repositories/subscription.repository';

import type { Pool } from 'pg';

/**
 * A family's plan, from the first arrival to the last webhook (X-02, `pricing.md`).
 *
 * The trial starts at first use, with no card. A webhook is verified, stored and applied in
 * one transaction: a replay stops at the stored event's unique id, a late event stops at the
 * state machine's timestamp check, and a failure part-way rolls the stored event back so the
 * provider's retry is applied in full.
 */
export type SubscriptionService = Readonly<{
  /** Whether this parent's children may start a session now. Server-side, every time. */
  entitlementFor(parentId: string): Promise<Entitlement>;
  /** For the parent's billing page: the plan and what it allows. */
  statusFor(
    parentId: string,
  ): Promise<Readonly<{ subscription: Subscription; entitlement: Entitlement }>>;
  checkout(parentId: string, plan: PaidPlan): Promise<Readonly<{ url: string }>>;
  portal(parentId: string): Promise<Readonly<{ url: string }>>;
  handleWebhook(rawBody: Buffer, signature: string | null): Promise<WebhookOutcome>;
}>;

export type WebhookOutcome =
  'applied' | 'replayed' | 'stale' | 'ignored_kind' | 'unknown_subscription';

const DAY_MS = 24 * 60 * 60 * 1_000;

export function createSubscriptionService(deps: {
  pool: Pool;
  subscriptions: SubscriptionRepository;
  /** Absent where Stripe is not configured: checkout, portal and webhooks answer 503. */
  provider: PaymentProvider | undefined;
  config: BillingConfig;
  clock: Clock;
  ids: IdGenerator;
  /** P0-28: where a verified consent card check goes. Absent where consent is not wired. */
  consentCheck?: Pick<ConsentCheckService, 'apply'>;
  /** X-02: told once, after the commit, when a family's payment first fails. Never throws. */
  onPaymentFailed?(subscription: Subscription): Promise<void>;
}): SubscriptionService {
  const trialFor = (parentId: string, repository = deps.subscriptions) => {
    const now = deps.clock.now();
    return repository.ensureTrial({
      id: deps.ids.next(),
      parentId,
      provider: deps.provider?.name ?? 'stripe',
      childLimit: deps.config.childLimit,
      trialEndsAt: new Date(now.getTime() + deps.config.trialDays * DAY_MS),
      at: now,
    });
  };
  const decide = (subscription: Subscription): Entitlement =>
    entitlementOf(subscription, deps.clock.now(), deps.config.graceDays);

  return {
    entitlementFor: async (parentId) => {
      if (!deps.config.enforced) return { entitled: true, reason: 'billing_off', graceUntil: null };
      return decide(await trialFor(parentId));
    },
    statusFor: async (parentId) => {
      const subscription = await trialFor(parentId);
      return { subscription, entitlement: decide(subscription) };
    },
    checkout: async (parentId, plan) => {
      const provider = requireProvider(deps.provider);
      const current = await deps.subscriptions.findByParent(parentId);
      return outageSafe(() =>
        provider.createCheckout({
          parentId,
          plan,
          customerId: current?.providerCustomerId ?? null,
        }),
      );
    },
    portal: async (parentId) => {
      const provider = requireProvider(deps.provider);
      const customerId = (await deps.subscriptions.findByParent(parentId))?.providerCustomerId;
      if (customerId == null) throw new ConflictError('portal asked for before any paid plan');
      return outageSafe(() => provider.createPortal({ customerId }));
    },
    handleWebhook: (rawBody, signature) => handleWebhook({ ...deps, trialFor }, rawBody, signature),
  };
}

async function handleWebhook(
  deps: Parameters<typeof createSubscriptionService>[0] &
    Readonly<{
      trialFor(parentId: string, repository: SubscriptionRepository): Promise<Subscription>;
    }>,
  rawBody: Buffer,
  signature: string | null,
): Promise<WebhookOutcome> {
  const provider = requireProvider(deps.provider);
  if (!provider.verifyWebhook(rawBody, signature, deps.clock.now())) {
    throw new UnauthorizedError('billing webhook signature did not verify');
  }
  const event = provider.parseEvent(rawBody);
  if (event === null) return 'ignored_kind';
  // P0-28: a consent card check, not a plan. Its own service records it and refunds it.
  if (event.kind === 'consent_verified') {
    return deps.consentCheck === undefined ? 'ignored_kind' : deps.consentCheck.apply(event);
  }
  const result = await withTransaction(deps.pool, async (tx): Promise<Applied> => {
    const repository = deps.subscriptions.withDb(tx);
    // A checkout names the parent; it can arrive before the redirect, or before any child has
    // used the trial, so the row is made here if it does not exist yet.
    if (event.parentId !== null) await deps.trialFor(event.parentId, repository);
    const current =
      event.parentId === null
        ? await repository.lockByProviderIds(event.subscriptionId, event.customerId)
        : await repository.lockByParent(event.parentId);
    const fresh = await repository.recordEvent({
      id: deps.ids.next(),
      subscriptionId: current?.id ?? null,
      event,
      receivedAt: deps.clock.now(),
    });
    if (!fresh) return { outcome: 'replayed', firstFailure: null };
    if (current === null) return { outcome: 'unknown_subscription', firstFailure: null };
    const next = applyEvent(current, event);
    if (next === null) return { outcome: 'stale', firstFailure: null };
    await repository.save(next, deps.clock.now());
    // X-02: "the parent is emailed once, not daily" — on the way into past_due, and never on a
    // second failure, a replay or a late event, which the checks above have already stopped.
    const first = next.status === 'past_due' && current.status !== 'past_due';
    return { outcome: 'applied', firstFailure: first ? next : null };
  });
  // After the commit: an email that fails is logged by the notifier, and never undoes a
  // payment state that is true.
  if (result.firstFailure !== null) await deps.onPaymentFailed?.(result.firstFailure);
  return result.outcome;
}

type Applied = Readonly<{ outcome: WebhookOutcome; firstFailure: Subscription | null }>;

/** A provider outage is a retry page for the parent, and nothing written (X-02 edge case). */
async function outageSafe<T>(call: () => Promise<T>): Promise<T> {
  try {
    return await call();
  } catch (error) {
    if (error instanceof PaymentProviderError) {
      throw new ServiceUnavailableError('payment provider unavailable', error);
    }
    throw error;
  }
}

function requireProvider(provider: PaymentProvider | undefined): PaymentProvider {
  if (provider === undefined) throw new ServiceUnavailableError('billing provider not configured');
  return provider;
}
