import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { PASSAGE_BANK, bankContentId } from '@/curriculum/reading/passage-bank';
import { sequentialUuids } from '@/lib/ids';
import { createOralReadingRepository } from '@/repositories/oral-reading.repository';
import { createPassageRepository } from '@/repositories/passage.repository';
import { seedPassageBank } from '@/services/reading/seed-passages';

import { createTestDatabase, shouldSkipDatabaseTests } from './db.harness';
import { NOW, STUDENT_ID, seedFamily } from './memory-history.fixture';

import type { TestDatabase } from './db.harness';

/** P4-03 over real tables: the bank in `content_item`, the cache by key, and recent readings. */
const suite = shouldSkipDatabaseTests() ? describe.skip : describe;

suite('P4-03 passages in the content cache', () => {
  let database: TestDatabase;
  let passages: ReturnType<typeof createPassageRepository>;

  beforeAll(async () => {
    database = await createTestDatabase();
  }, 60_000);
  afterAll(async () => database.drop());
  beforeEach(async () => {
    await database.truncateAll();
    await seedFamily(database);
    passages = createPassageRepository({ db: database.pool, ids: sequentialUuids() });
  });

  it('seeds the reviewed bank under stable ids, and a reseed adds nothing', async () => {
    await seedPassageBank(passages);
    await seedPassageBank(passages);
    const { rows } = await database.pool.query<{ count: number }>(
      "SELECT COUNT(*)::int AS count FROM content_item WHERE kind = 'passage'",
    );
    expect(rows[0]?.count).toBe(PASSAGE_BANK.length);
    const first = PASSAGE_BANK[0];
    if (first === undefined) throw new Error('empty bank');
    const stored = await database.pool.query<{ text: string }>(
      "SELECT body ->> 'text' AS text FROM content_item WHERE id = $1",
      [bankContentId(first.id)],
    );
    expect(stored.rows[0]?.text).toBe(first.text);
  });

  it('finds verified generations by their taught-set key, least used first', async () => {
    const input = {
      cacheKey: 'key-1',
      skillCode: 'PH.CVC',
      band: 'early',
      target: 'CVC_SHORT_A',
      patterns: ['CVC_SHORT_A'],
      sourceModel: 'test',
      promptVersion: '1.0.0',
      at: NOW,
    };
    const used = await passages.insertGenerated({ ...input, text: 'A cat sat.' });
    const fresh = await passages.insertGenerated({ ...input, text: 'A rat ran.' });
    await passages.markUsed(used.contentId);
    expect((await passages.findByKey('key-1')).map((passage) => passage.contentId)).toEqual([
      fresh.contentId,
      used.contentId,
    ]);
    expect(await passages.findByKey('key-2')).toEqual([]);
  });

  it('knows the passages a child read most recently', async () => {
    await seedPassageBank(passages);
    const readings = createOralReadingRepository({ db: database.pool, ids: sequentialUuids() });
    const [older, newer] = PASSAGE_BANK;
    if (older === undefined || newer === undefined) throw new Error('empty bank');
    for (const [passage, at] of [
      [older, NOW],
      [newer, new Date(NOW.getTime() + 60_000)],
    ] as const) {
      await readings.insert({
        studentId: STUDENT_ID,
        sessionId: null,
        eventId: null,
        passageId: bankContentId(passage.id),
        at,
        wcpm: 30,
        wcpmLower: 25,
        wcpmUpper: 35,
        accuracy: 0.9,
        confidence: 'adequate',
        speaker: 'expected',
        missedWords: [],
        durable: true,
      });
    }
    expect(await passages.recentlyRead(STUDENT_ID, 3)).toEqual([newer.text, older.text]);
  });
});
