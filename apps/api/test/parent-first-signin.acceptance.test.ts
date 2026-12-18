import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createTestDatabase, shouldSkipDatabaseTests } from './db.harness';
import { buildHarness, PARENT_TOKEN, type Harness } from './identity.fixture';

import type { TestDatabase } from './db.harness';

/**
 * P2H-12: a parent's row is made on their first authenticated request. An app that opens
 * several screens at once sends several of those together, and they all found no parent and
 * all tried to make one; every one but the first got a 409 from the unique index. Now the
 * losers read back the row the winner wrote.
 */
const suite = shouldSkipDatabaseTests() ? describe.skip : describe;

suite("a parent's first requests, arriving together", () => {
  let database: TestDatabase;
  let harness: Harness;

  beforeAll(async () => {
    database = await createTestDatabase();
  }, 60_000);
  afterAll(async () => database.drop());
  beforeEach(async () => {
    await database.truncateAll();
    harness = buildHarness(database);
  });

  it('all succeed, and make one family between them', async () => {
    const responses = await Promise.all(
      Array.from({ length: 5 }, () =>
        request(harness.app)
          .get('/api/v1/parent/children')
          .set('authorization', `Bearer ${PARENT_TOKEN}`),
      ),
    );

    expect(responses.map((response) => response.status)).toEqual([200, 200, 200, 200, 200]);
    const parents = await database.pool.query<{ count: number }>(
      'SELECT COUNT(*)::int AS count FROM parent',
    );
    expect(parents.rows[0]?.count).toBe(1);
  });
});
