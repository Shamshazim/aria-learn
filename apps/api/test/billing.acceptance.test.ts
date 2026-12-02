import { createHmac } from 'node:crypto';

import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { childSummarySchema } from '@aria/shared';

import type { BillingConfig } from '@/config/billing';
import { uuidGenerator } from '@/lib/ids';
import { createParentRepository } from '@/repositories/parent.repository';
import { createSubscriptionRepository } from '@/repositories/subscription.repository';
import { parseEnvelope, parseError } from '@/testing/envelope';

import { createTestDatabase, shouldSkipDatabaseTests } from './db.harness';
import { buildHarness, cookieFrom, PARENT_TOKEN, type Harness } from './identity.fixture';

import type { TestDatabase } from './db.harness';

/**
 * X-02 end to end, over the real tables and the real app: the trial, the 402 a child's app
 * turns into "not right now", Stripe's signed webhooks (tampered, replayed, late), and the
 * rule that not paying never deletes anything.
 */
const suite = shouldSkipDatabaseTests() ? describe.skip : describe;

const WEBHOOK_SECRET = 'whsec_acceptance123';
const DAY = 24 * 60 * 60 * 1_000;
const BILLING: BillingConfig = {
  enforced: true,
  trialDays: 14,
  graceDays: 7,
  childLimit: 3,
  stripe: {
    secretKey: 'sk_test_acceptance1',
    webhookSecret: WEBHOOK_SECRET,
    prices: { monthly: 'price_monthly1', yearly: 'price_yearly1' },
    returnUrl: 'https://parents.aria.test/billing',
    consentCheckCents: 50,
  },
};

suite('a family paying for Aria (X-02)', () => {
  let database: TestDatabase;
  let harness: Harness;
  let clockNow: () => Date;

  beforeAll(async () => {
    database = await createTestDatabase();
  }, 60_000);

  afterAll(async () => {
    await database.drop();
  });

  beforeEach(async () => {
    await database.truncateAll();
    harness = buildHarness(database, { billing: BILLING });
    // The harness clock starts here and moves only with `advance`.
    let offset = 0;
    const start = new Date('2026-08-25T10:00:00.000Z').getTime();
    const advance = harness.advance;
    harness = {
      ...harness,
      advance: (ms) => {
        offset += ms;
        advance(ms);
      },
    };
    clockNow = () => new Date(start + offset);
  });

  const asParent = (method: 'get' | 'post', path: string) =>
    request(harness.app)[method](path).set('authorization', `Bearer ${PARENT_TOKEN}`);

  async function childSignedIn(): Promise<Readonly<{ childId: string; cookie: string }>> {
    const added = await asParent('post', '/api/v1/parent/children')
      .send({ displayName: 'Sam', grade: '4', avatar: 'owl' })
      .expect(201);
    const childId = parseEnvelope(childSummarySchema, added).id;
    await request(harness.app)
      .patch(`/api/v1/parent/children/${childId}`)
      .set('authorization', `Bearer ${PARENT_TOKEN}`)
      .send({ login: { pin: '4321' } })
      .expect(200);
    return { childId, cookie: await signIn(childId) };
  }

  async function signIn(childId: string): Promise<string> {
    const response = await asParent('post', '/api/v1/auth/child/login')
      .send({ childId, pin: '4321' })
      .expect(200);
    return cookieFrom(response);
  }

  const arrive = (cookie: string) =>
    request(harness.app).post('/api/v1/student/arrival').set('Cookie', cookie).send({});

  async function parentId(): Promise<string> {
    const parent = await createParentRepository({
      db: database.db,
      ids: uuidGenerator,
    }).findBySupabaseUserId('supabase-1');
    if (parent === null) throw new Error('the parent row was never created');
    return parent.id;
  }

  /** A Stripe event, signed now by the harness clock, as Stripe would send it. */
  function webhook(
    id: string,
    type: string,
    object: Record<string, unknown>,
    secret = WEBHOOK_SECRET,
  ) {
    const seconds = Math.floor(clockNow().getTime() / 1_000);
    const body = JSON.stringify({ id, type, created: seconds, data: { object } });
    const digest = createHmac('sha256', secret)
      .update(`${String(seconds)}.${body}`)
      .digest('hex');
    return request(harness.app)
      .post('/api/v1/billing/webhook')
      .set('content-type', 'application/json')
      .set('stripe-signature', `t=${String(seconds)},v1=${digest}`)
      .send(body);
  }

  const subscription = async () =>
    createSubscriptionRepository(database.db).findByParent(await parentId());

  it('starts a no-card trial at first use, and after it a child gets a 402 that names no price', async () => {
    const { childId, cookie } = await childSignedIn();
    await arrive(cookie).expect(200);
    await expect(subscription()).resolves.toMatchObject({ plan: 'trial', status: 'trialing' });

    harness.advance(15 * DAY);
    const again = await signIn(childId);
    const refused = await arrive(again);

    expect(refused.status).toBe(402);
    expect(parseError(refused).code).toBe('PAYMENT_REQUIRED');
    expect(refused.text).not.toMatch(/\$|price|12\.99|99/u);
  });

  it('lets a session already under way finish after the trial ends', async () => {
    const { childId, cookie } = await childSignedIn();
    await arrive(cookie).expect(200);
    harness.advance(14 * DAY - 10 * 60_000);
    const late = await signIn(childId);
    await arrive(late).expect(200);

    // Twenty minutes later the trial has ended but the child's session has not: what is under
    // way carries on, and only the next arrival is refused.
    harness.advance(20 * 60_000);
    await request(harness.app)
      .get('/api/v1/student/session/current')
      .set('Cookie', late)
      .expect(200);
    await arrive(late).expect(402);
  });

  it('makes the family paid on a signed checkout, refuses a tampered one, and applies a replay once', async () => {
    const { childId } = await childSignedIn();
    const parent = await parentId();
    const checkout = {
      client_reference_id: parent,
      customer: 'cus_1',
      subscription: 'sub_1',
      metadata: { plan: 'monthly' },
      customer_details: { email: 'grown.up@example.test' },
    };

    await webhook('evt_x', 'checkout.session.completed', checkout, 'whsec_somebodyelse').expect(
      401,
    );
    // Refused before anything was read or written: still the trial adding a child began.
    await expect(subscription()).resolves.toMatchObject({ plan: 'trial', status: 'trialing' });
    const none = await database.pool.query<{ count: string }>(
      'SELECT count(*)::text AS count FROM subscription_event',
    );
    expect(none.rows[0]?.count).toBe('0');

    await webhook('evt_1', 'checkout.session.completed', checkout).expect(200);
    await webhook('evt_1', 'checkout.session.completed', checkout).expect(200);
    await expect(subscription()).resolves.toMatchObject({
      plan: 'monthly',
      status: 'active',
      providerCustomerId: 'cus_1',
    });
    const stored = await database.pool.query<{ count: string; payload: unknown }>(
      'SELECT count(*)::text AS count, max(payload::text) AS payload FROM subscription_event',
    );
    expect(stored.rows[0]?.count).toBe('1');
    expect(String(stored.rows[0]?.payload)).not.toContain('grown.up@example.test');

    harness.advance(15 * DAY);
    await arrive(await signIn(childId)).expect(200);
  });

  it('ignores a late, older event, and keeps sessions running through the grace period', async () => {
    const { childId } = await childSignedIn();
    const parent = await parentId();
    await webhook('evt_1', 'checkout.session.completed', {
      client_reference_id: parent,
      customer: 'cus_1',
      subscription: 'sub_1',
      metadata: { plan: 'yearly' },
    }).expect(200);

    harness.advance(DAY);
    await webhook('evt_2', 'invoice.payment_failed', {
      customer: 'cus_1',
      subscription: 'sub_1',
    }).expect(200);
    harness.advance(DAY);
    await webhook('evt_3', 'invoice.paid', { customer: 'cus_1', subscription: 'sub_1' }).expect(
      200,
    );
    await expect(subscription()).resolves.toMatchObject({ status: 'active', pastDueSince: null });

    harness.advance(DAY);
    await webhook('evt_4', 'invoice.payment_failed', {
      customer: 'cus_1',
      subscription: 'sub_1',
    }).expect(200);
    harness.advance(6 * DAY);
    await arrive(await signIn(childId)).expect(200);
    harness.advance(2 * DAY);
    await arrive(await signIn(childId)).expect(402);
  });

  it('deletes nothing when the family cancels or is refunded', async () => {
    const { childId } = await childSignedIn();
    const parent = await parentId();
    await webhook('evt_1', 'checkout.session.completed', {
      client_reference_id: parent,
      customer: 'cus_1',
      subscription: 'sub_1',
      metadata: { plan: 'monthly' },
    }).expect(200);
    harness.advance(DAY);
    // A partial refund is goodwill, not the money going back: the plan stands.
    await webhook('evt_2', 'charge.refunded', { customer: 'cus_1', refunded: false }).expect(200);
    await expect(subscription()).resolves.toMatchObject({ status: 'active' });
    harness.advance(DAY);
    await webhook('evt_3', 'charge.refunded', { customer: 'cus_1', refunded: true }).expect(200);

    await expect(subscription()).resolves.toMatchObject({ status: 'canceled' });
    const children = await asParent('get', '/api/v1/parent/children').expect(200);
    expect(children.text).toContain(childId);
    await arrive(await signIn(childId)).expect(402);
  });

  it('shows the parent their plan, and answers an unknown event kind with a 200', async () => {
    await childSignedIn();
    const status = await asParent('get', '/api/v1/parent/billing').expect(200);
    expect(status.body).toMatchObject({ data: { plan: 'trial', entitled: true, childLimit: 3 } });

    await webhook('evt_9', 'customer.created', { id: 'cus_9' }).expect(200);
  });

  it('refuses a fourth child, and the three already learning keep going', async () => {
    const { childId, cookie } = await childSignedIn();
    for (const name of ['Ada', 'Ben']) {
      await asParent('post', '/api/v1/parent/children')
        .send({ displayName: name, grade: '2', avatar: 'fox' })
        .expect(201);
    }

    const fourth = await asParent('post', '/api/v1/parent/children').send({
      displayName: 'Cleo',
      grade: '1',
      avatar: 'owl',
    });

    expect(fourth.status).toBe(409);
    expect(parseError(fourth).code).toBe('CHILD_LIMIT_REACHED');
    await arrive(cookie).expect(200);
    expect(childId).toBeTruthy();
  });
});
