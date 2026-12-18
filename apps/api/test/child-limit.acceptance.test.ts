import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import type { BillingConfig } from '@/config/billing';
import { parseError } from '@/testing/envelope';

import { createTestDatabase, shouldSkipDatabaseTests } from './db.harness';
import { buildHarness, PARENT_TOKEN, type Harness } from './identity.fixture';

import type { TestDatabase } from './db.harness';

/**
 * X-02: a plan covers three children, and two "add a child" taps at once cannot make it four.
 *
 * The limit used to be checked by one query and the child written by another, so requests
 * that arrived together all counted the same two children and all went ahead. Now the count
 * and the insert share a transaction behind a per-family lock, and this test sends them
 * together on purpose.
 */
const suite = shouldSkipDatabaseTests() ? describe.skip : describe;

const BILLING: BillingConfig = {
  enforced: true,
  trialDays: 14,
  graceDays: 7,
  childLimit: 3,
  stripe: undefined,
};

suite('the child limit, under concurrent requests', () => {
  let database: TestDatabase;
  let harness: Harness;

  beforeAll(async () => {
    database = await createTestDatabase();
  }, 60_000);
  afterAll(async () => database.drop());
  beforeEach(async () => {
    await database.truncateAll();
    harness = buildHarness(database, { billing: BILLING });
  });

  it('adds exactly as many children as the plan covers when five requests arrive at once', async () => {
    // The parent row is made on a parent's first request; made here, so the burst below is
    // about the child limit and not about five first sign-ins racing to create one parent.
    await request(harness.app)
      .get('/api/v1/parent/children')
      .set('authorization', `Bearer ${PARENT_TOKEN}`)
      .expect(200);
    const responses = await Promise.all(
      ['Ada', 'Ben', 'Cleo', 'Dev', 'Eli'].map((displayName) =>
        request(harness.app)
          .post('/api/v1/parent/children')
          .set('authorization', `Bearer ${PARENT_TOKEN}`)
          .send({ displayName, grade: '2', avatar: 'fox' }),
      ),
    );

    const statuses = responses.map((response) => response.status).sort();
    expect(statuses).toEqual([201, 201, 201, 409, 409]);
    const refused = responses.filter((response) => response.status === 409);
    expect(refused.map((response) => parseError(response).code)).toEqual([
      'CHILD_LIMIT_REACHED',
      'CHILD_LIMIT_REACHED',
    ]);
    const stored = await database.pool.query<{ count: number }>(
      'SELECT COUNT(*)::int AS count FROM student',
    );
    expect(stored.rows[0]?.count).toBe(3);
  });
});
