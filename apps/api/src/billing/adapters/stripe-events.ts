import { createHmac, timingSafeEqual } from 'node:crypto';

import type { BillingEvent, PaidPlan, SubscriptionStatus } from '@/billing/billing.types';

/**
 * Stripe's webhooks, verified and normalised (X-02). No SDK: the signature scheme is
 * documented — HMAC-SHA256, keyed by the endpoint secret, over `timestamp.body` — and the
 * events are read field by field, so a new Stripe API version that moves a field is a failing
 * test here, not an `any` flowing through billing.
 */
const TOLERANCE_SECONDS = 5 * 60;

export function verifyStripeSignature(
  rawBody: Buffer,
  header: string | null,
  secret: string,
  now: Date,
): boolean {
  if (header === null) return false;
  const parts = header.split(',').map((part) => {
    const separator = part.indexOf('=');
    return { key: part.slice(0, separator), value: part.slice(separator + 1) };
  });
  const timestamp = Number(parts.find((part) => part.key === 't')?.value);
  const signatures = parts.filter((part) => part.key === 'v1').map((part) => part.value);
  if (!Number.isInteger(timestamp) || signatures.length === 0) return false;
  if (Math.abs(now.getTime() / 1_000 - timestamp) > TOLERANCE_SECONDS) return false;
  const expected = createHmac('sha256', secret)
    .update(`${String(timestamp)}.`)
    .update(rawBody)
    .digest();
  return signatures.some((signature) => {
    const given = Buffer.from(signature, 'hex');
    return given.length === expected.length && timingSafeEqual(given, expected);
  });
}

type Prices = Readonly<{ monthly: string; yearly: string }>;

/** The parts of a Stripe event billing reads. Everything else, the parent's email included, is dropped here. */
export function parseStripeEvent(rawBody: Buffer, prices: Prices): BillingEvent | null {
  const event = record(JSON.parse(rawBody.toString('utf8')));
  const object = record(record(event.data).object);
  const id = text(event.id);
  const created = number(event.created);
  if (id === null || created === null) return null;
  const consent = consentEvent(text(event.type), object, id, created);
  if (consent !== undefined) return consent;
  const kind = KINDS[text(event.type) ?? ''];
  if (kind === undefined) return null;
  // `charge.refunded` fires for a partial refund too: a goodwill refund of a few dollars is not
  // the family's money going back, so only a charge refunded in full ends their access.
  if (text(event.type) === 'charge.refunded' && object.refunded !== true) return null;
  const subscription =
    kind === 'checkout_completed' ? text(object.subscription) : subscriptionId(object, kind);
  return {
    id,
    at: new Date(created * 1_000),
    kind,
    parentId: text(object.client_reference_id) ?? text(record(object.metadata).parent_id),
    customerId: text(object.customer),
    subscriptionId: subscription,
    plan: planOf(object, prices),
    status: kind === 'subscription_updated' ? statusOf(text(object.status)) : null,
    currentPeriodEnd: periodEnd(object),
    cancelAtPeriodEnd: object.cancel_at_period_end === true,
  };
}

/**
 * P0-28: a completed checkout whose purpose is the consent card check. `undefined` means "not a
 * consent checkout, read it as billing"; `null` means a consent checkout that has not been paid.
 */
function consentEvent(
  type: string | null,
  object: Readonly<Record<string, unknown>>,
  id: string,
  created: number,
): BillingEvent | null | undefined {
  const metadata = record(object.metadata);
  if (type !== 'checkout.session.completed' || text(metadata.purpose) !== 'consent')
    return undefined;
  const paymentId = text(object.payment_intent);
  const parentId = text(metadata.parent_id) ?? text(object.client_reference_id);
  const disclosureVersion = text(metadata.disclosure_version);
  if (object.payment_status !== 'paid' || paymentId === null || parentId === null) return null;
  if (disclosureVersion === null) return null;
  return {
    id,
    at: new Date(created * 1_000),
    kind: 'consent_verified',
    parentId,
    customerId: text(object.customer),
    subscriptionId: null,
    plan: null,
    status: null,
    currentPeriodEnd: null,
    cancelAtPeriodEnd: false,
    paymentId,
    disclosureVersion,
  };
}

const KINDS: Readonly<Record<string, BillingEvent['kind']>> = {
  'checkout.session.completed': 'checkout_completed',
  'customer.subscription.created': 'subscription_updated',
  'customer.subscription.updated': 'subscription_updated',
  'customer.subscription.deleted': 'subscription_deleted',
  'invoice.paid': 'payment_succeeded',
  'invoice.payment_failed': 'payment_failed',
  'charge.refunded': 'refunded',
  // Known gap: a Stripe Dispute carries no customer, subscription or metadata, so this event
  // never finds the family's subscription and is stored as unmatched. Acting on a chargeback
  // needs the dispute's charge looked up first; see X-02's open items.
  'charge.dispute.created': 'refunded',
};

function subscriptionId(
  object: Readonly<Record<string, unknown>>,
  kind: BillingEvent['kind'],
): string | null {
  if (kind === 'subscription_updated' || kind === 'subscription_deleted') return text(object.id);
  // Invoices name it directly in older API versions and under `parent` in newer ones.
  const details = record(record(object.parent).subscription_details);
  return text(object.subscription) ?? text(details.subscription);
}

function planOf(object: Readonly<Record<string, unknown>>, prices: Prices): PaidPlan | null {
  const metadata = text(record(object.metadata).plan);
  if (metadata === 'monthly' || metadata === 'yearly') return metadata;
  const price = text(record(record(firstItem(object)).price).id);
  if (price === prices.monthly) return 'monthly';
  if (price === prices.yearly) return 'yearly';
  return null;
}

function statusOf(status: string | null): SubscriptionStatus | null {
  switch (status) {
    case 'active':
    case 'trialing':
      return 'active';
    case 'past_due':
    case 'unpaid':
      return 'past_due';
    case 'canceled':
      return 'canceled';
    case 'incomplete_expired':
      return 'expired';
    default:
      return null;
  }
}

/** On the subscription in older API versions, on its first item in newer ones; on an invoice, its line. */
function periodEnd(object: Readonly<Record<string, unknown>>): Date | null {
  const lines = record(object.lines).data;
  const line = record(Array.isArray(lines) ? lines[0] : null);
  const seconds =
    number(object.current_period_end) ??
    number(record(firstItem(object)).current_period_end) ??
    number(record(line.period).end);
  return seconds === null ? null : new Date(seconds * 1_000);
}

function firstItem(object: Readonly<Record<string, unknown>>): unknown {
  const data = record(object.items).data;
  return Array.isArray(data) ? data[0] : null;
}

function record(value: unknown): Readonly<Record<string, unknown>> {
  return isRecord(value) ? value : {};
}

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null;
}

function number(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}
