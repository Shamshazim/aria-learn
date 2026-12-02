import { z } from 'zod';

import type { ApiClient } from '@/api';

/**
 * The family's account (X-02): the cloud disclosure a parent accepts before adding a child, and
 * the plan. Parent-only — every call carries the parent's bearer token, and nothing here is
 * reachable from a child's screen.
 */
const disclosureSchema = z.object({
  version: z.string(),
  accepted: z.boolean(),
  vendors: z.array(
    z.object({
      name: z.string(),
      role: z.string(),
      receives: z.string(),
      about: z.enum(['child', 'parent']),
    }),
  ),
  childData: z.array(z.object({ key: z.string(), label: z.string(), description: z.string() })),
});

const billingSchema = z.object({
  plan: z.enum(['trial', 'monthly', 'yearly']),
  status: z.enum(['trialing', 'active', 'past_due', 'canceled', 'expired']),
  entitled: z.boolean(),
  reason: z.string(),
  childLimit: z.number().int(),
  trialEndsAt: z.string().nullable(),
  currentPeriodEnd: z.string().nullable(),
  graceUntil: z.string().nullable(),
  cancelsAtPeriodEnd: z.boolean(),
});

const redirectSchema = z.object({ url: z.url() });
/** P0-28: the consent history. Only whether a live one exists matters to these screens. */
const consentsSchema = z.array(z.object({ withdrawnAt: z.string().nullable() }).loose());
const acceptedSchema = z.object({ accepted: z.literal(true) });

export type CloudDisclosure = z.infer<typeof disclosureSchema>;
export type BillingStatus = z.infer<typeof billingSchema>;
export type PaidPlan = 'monthly' | 'yearly';

export type AccountApi = Readonly<{
  disclosure(token: string): Promise<CloudDisclosure>;
  acceptDisclosure(token: string, version: string): Promise<void>;
  billing(token: string): Promise<BillingStatus>;
  /** Stripe's hosted checkout page for this plan. */
  checkout(token: string, plan: PaidPlan): Promise<string>;
  /** Stripe's page for changing a card or plan, or cancelling. */
  portal(token: string): Promise<string>;
  /** P0-28: whether this parent has live, verified consent on file. */
  consented(token: string): Promise<boolean>;
  /** P0-28: Stripe's page for the 50¢ card check, refunded straight away. */
  startConsentCheck(token: string): Promise<string>;
}>;

export function createAccountApi(client: ApiClient): AccountApi {
  const asParent = (token: string) => ({ headers: { authorization: `Bearer ${token}` } });
  // A checkout or portal request is safe to send twice; the key keeps a double tap one request.
  const once = (token: string) => ({ ...asParent(token), idempotencyKey: crypto.randomUUID() });
  return {
    disclosure: (token) =>
      client.get('/api/v1/parent/disclosure', disclosureSchema, asParent(token)),
    acceptDisclosure: async (token, version) => {
      await client.post(
        '/api/v1/parent/disclosure/accept',
        { version },
        acceptedSchema,
        once(token),
      );
    },
    billing: (token) => client.get('/api/v1/parent/billing', billingSchema, asParent(token)),
    checkout: async (token, plan) =>
      (await client.post('/api/v1/parent/billing/checkout', { plan }, redirectSchema, once(token)))
        .url,
    portal: async (token) =>
      (await client.post('/api/v1/parent/billing/portal', {}, redirectSchema, once(token))).url,
    consented: async (token) =>
      (await client.get('/api/v1/parent/consent', consentsSchema, asParent(token))).some(
        (record) => record.withdrawnAt === null,
      ),
    startConsentCheck: async (token) =>
      (await client.post('/api/v1/parent/consent/card-check', {}, redirectSchema, once(token))).url,
  };
}
