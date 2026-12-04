import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { uuidGenerator } from '@/lib/ids';
import { createCloudDisclosureRepository } from '@/repositories/cloud-disclosure.repository';
import { createParentRepository } from '@/repositories/parent.repository';

import { createTestDatabase, shouldSkipDatabaseTests } from './db.harness';

import type { TestDatabase } from './db.harness';

/** X-02, migration 035: the accepted cloud disclosure lives on the parent row. */
const suite = shouldSkipDatabaseTests() ? describe.skip : describe;

suite('the accepted cloud disclosure, migration 035', () => {
  let database: TestDatabase;

  beforeAll(async () => {
    database = await createTestDatabase();
  }, 60_000);

  afterAll(async () => {
    await database.drop();
  });

  beforeEach(async () => {
    await database.truncateAll();
  });

  it('is nothing until accepted, then the latest version accepted', async () => {
    const parent = await createParentRepository({ db: database.db, ids: uuidGenerator }).insert({
      email: null,
      displayName: 'Parent',
    });
    const disclosures = createCloudDisclosureRepository(database.db);

    await expect(disclosures.acceptedVersion(parent.id)).resolves.toBeNull();
    await disclosures.accept(parent.id, 'cd-first0000000', new Date('2026-12-01T10:00:00Z'));
    await disclosures.accept(parent.id, 'cd-second000000', new Date('2026-12-02T10:00:00Z'));

    await expect(disclosures.acceptedVersion(parent.id)).resolves.toBe('cd-second000000');
  });

  it('refuses a version string longer than any the API issues', async () => {
    const parent = await createParentRepository({ db: database.db, ids: uuidGenerator }).insert({
      email: null,
      displayName: 'Parent',
    });

    await expect(
      createCloudDisclosureRepository(database.db).accept(parent.id, 'x'.repeat(41), new Date()),
    ).rejects.toThrow();
  });
});
