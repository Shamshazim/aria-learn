import { createHmac } from 'node:crypto';

import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { childSummarySchema } from '@aria/shared';

import type { BillingConfig } from '@/config/billing';
import { uuidGenerator } from '@/lib/ids';
import type { EmailMessage } from '@/notifications/email.port';
import { createParentRepository } from '@/repositories/parent.repository';
import { parseEnvelope } from '@/testing/envelope';

import { createTestDatabase, shouldSkipDatabaseTests } from './db.harness';
import { buildHarness, PARENT_EMAIL, PARENT_TOKEN, type Harness } from './identity.fixture';

import type { TestDatabase } from './db.harness';

/**
 * X-02: "the parent is emailed once, not daily" — through the real webhook path and the real
 * tables, with the sender recording what it was asked to send.
 */
const suite = shouldSkipDatabaseTests() ? describe.skip : describe;
const SECRET = 'whsec_paymentfailed123';
const DAY = 24 * 60 * 60 * 1_000;
const BILLING: BillingConfig = {
  enforced: true,
  trialDays: 14,
  graceDays: 7,
  childLimit: 3,
  stripe: {
    secretKey: 'sk_test_paymentfailed',
    webhookSecret: SECRET,
    prices: { monthly: 'price_monthly1', yearly: 'price_yearly1' },
    returnUrl: 'https://parents.aria.test/parent/billing',
    consentCheckCents: 50,
  },
};

suite('the payment-failed email', () => {
  let database: TestDatabase;
  let harness: Harness;
  let sent: EmailMessage[];
  let now: number;

  beforeAll(async () => {
    database = await createTestDatabase();
  }, 60_000);

  afterAll(async () => {
    await database.drop();
  });

  beforeEach(async () => {
    await database.truncateAll();
    sent = [];
    now = new Date('2026-08-25T10:00:00.000Z').getTime();
    harness = buildHarness(database, {
      billing: BILLING,
      email: {
        send: (message) => {
          sent.push(message);
          return Promise.resolve();
        },
      },
    });
    // Adding a child creates the parent row, with the address the parent signed in with.
    const added = await request(harness.app)
      .post('/api/v1/parent/children')
      .set('authorization', `Bearer ${PARENT_TOKEN}`)
      .send({ displayName: 'Sam', grade: '4', avatar: 'owl' })
      .expect(201);
    parseEnvelope(childSummarySchema, added);
  });

  function advance(ms: number): void {
    now += ms;
    harness.advance(ms);
  }

  function webhook(id: string, type: string, object: Record<string, unknown>) {
    const seconds = Math.floor(now / 1_000);
    const body = JSON.stringify({ id, type, created: seconds, data: { object } });
    const digest = createHmac('sha256', SECRET)
      .update(`${String(seconds)}.${body}`)
      .digest('hex');
    return request(harness.app)
      .post('/api/v1/billing/webhook')
      .set('content-type', 'application/json')
      .set('stripe-signature', `t=${String(seconds)},v1=${digest}`)
      .send(body)
      .expect(200);
  }

  async function paying(): Promise<void> {
    const parent = await createParentRepository({
      db: database.db,
      ids: uuidGenerator,
    }).findBySupabaseUserId('supabase-1');
    await webhook('evt_checkout', 'checkout.session.completed', {
      client_reference_id: parent?.id,
      customer: 'cus_1',
      subscription: 'sub_1',
      metadata: { plan: 'monthly' },
    });
  }

  const failure = (id: string) =>
    webhook(id, 'invoice.payment_failed', { customer: 'cus_1', subscription: 'sub_1' });

  it('tells the parent once, with the date lessons carry on until and where to fix it', async () => {
    await paying();
    advance(DAY);
    await failure('evt_fail_1');

    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({
      to: PARENT_EMAIL,
      subject: 'Your Aria payment didn’t go through',
    });
    expect(sent[0]?.text).toContain('https://parents.aria.test/parent/billing');
    expect(sent[0]?.text).toContain('Lessons keep working until Wednesday, September 2');
  });

  it('does not email again for a second failure, or for a replay of the first', async () => {
    await paying();
    advance(DAY);
    await failure('evt_fail_1');
    await failure('evt_fail_1');
    advance(DAY);
    await failure('evt_fail_2');

    expect(sent).toHaveLength(1);
  });

  it('emails again only after the family has paid and then failed afresh', async () => {
    await paying();
    advance(DAY);
    await failure('evt_fail_1');
    advance(DAY);
    await webhook('evt_paid', 'invoice.paid', { customer: 'cus_1', subscription: 'sub_1' });
    advance(30 * DAY);
    await failure('evt_fail_next_month');

    expect(sent).toHaveLength(2);
  });
});
