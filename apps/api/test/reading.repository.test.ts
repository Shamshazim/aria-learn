import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { READING_SKILLS } from '@/curriculum/inventory/reading.skills';
import { PHONICS_PATTERNS } from '@/curriculum/reading/phonics-patterns.data';
import { SIGHT_WORDS } from '@/curriculum/reading/sight-words.data';
import { sequentialUuids } from '@/lib/ids';
import { createOralReadingRepository } from '@/repositories/oral-reading.repository';
import { createPhonicsPatternRepository } from '@/repositories/phonics-pattern.repository';
import { createSessionEventRepository } from '@/repositories/session-event.repository';
import { createSkillStateRepository } from '@/repositories/skill-state.repository';
import { createStudentPhonicsRepository } from '@/repositories/student-phonics.repository';
import { seedPhonicsPatterns } from '@/services/reading/seed-reading';
import { createTaughtPatternsService } from '@/services/reading/taught-patterns.service';
import type { PhonicsPattern } from '@/types/reading';

import { createTestDatabase, shouldSkipDatabaseTests } from './db.harness';
import { NOW, SESSION_ID, STUDENT_ID, seedFamily } from './memory-history.fixture';

import type { TestDatabase } from './db.harness';

/** P4-01 over real tables: the seed, the taught list, oral readings, and erasure. */
const suite = shouldSkipDatabaseTests() ? describe.skip : describe;
const clock = { now: () => NOW };

suite('P4-01 the phonics ladder and oral-reading tables', () => {
  let database: TestDatabase;
  let patterns: ReturnType<typeof createPhonicsPatternRepository>;
  let seeded: readonly PhonicsPattern[];

  beforeAll(async () => {
    database = await createTestDatabase();
  }, 60_000);
  afterAll(async () => database.drop());
  beforeEach(async () => {
    await database.truncateAll();
    await seedFamily(database);
    await createSkillStateRepository({ db: database.pool, clock }).seed(READING_SKILLS, []);
    patterns = createPhonicsPatternRepository({ db: database.pool, ids: sequentialUuids() });
    await seedPhonicsPatterns(patterns, READING_SKILLS);
    seeded = await patterns.list();
  });

  const pattern = (code: string): PhonicsPattern => {
    const found = seeded.find((item) => item.code === code);
    if (found === undefined) throw new Error(`no pattern ${code}`);
    return found;
  };

  it('seeds every pattern in ladder order, and a second seed changes no id and adds nothing', async () => {
    expect(seeded.map((item) => item.code)).toEqual(PHONICS_PATTERNS.map((item) => item.code));

    await seedPhonicsPatterns(
      createPhonicsPatternRepository({ db: database.pool, ids: sequentialUuids() }),
      READING_SKILLS,
    );

    expect(await patterns.list()).toEqual(seeded);
  });

  it('updates a pattern in place by its code', async () => {
    const first = PHONICS_PATTERNS[0];
    if (first === undefined) throw new Error('no patterns');

    const updated = await patterns.upsert({ ...first, name: 'Short a, renamed' });

    expect(updated).toMatchObject({ id: pattern(first.code).id, name: 'Short a, renamed' });
  });

  it('answers taughtPatternsFor from the rows: empty for a new child, then in ladder order', async () => {
    const studentPhonics = createStudentPhonicsRepository(database.pool);
    const service = createTaughtPatternsService({ studentPhonics });
    expect(await service.taughtPatternsFor(STUDENT_ID)).toEqual({
      patterns: [],
      sightWords: SIGHT_WORDS[0],
      rung: 0,
    });

    for (const code of ['DIGRAPH_SH', 'CVC_SHORT_A']) {
      await studentPhonics.recordTaught({
        studentId: STUDENT_ID,
        patternId: pattern(code).id,
        at: NOW,
        sourceEventId: null,
      });
    }

    const taught = await service.taughtPatternsFor(STUDENT_ID);
    expect(taught.patterns.map((item) => item.code)).toEqual(['CVC_SHORT_A', 'DIGRAPH_SH']);
    expect(taught.rung).toBe(2);
  });

  it('keeps the first taught_at when a pattern is taught again', async () => {
    const studentPhonics = createStudentPhonicsRepository(database.pool);
    const later = new Date(NOW.getTime() + 60_000);
    for (const at of [NOW, later]) {
      await studentPhonics.recordTaught({
        studentId: STUDENT_ID,
        patternId: pattern('CVC_SHORT_A').id,
        at,
        sourceEventId: null,
      });
    }
    const { rows } = await database.pool.query<{ taught_at: Date }>(
      'SELECT taught_at FROM student_phonics WHERE student_id = $1',
      [STUDENT_ID],
    );
    expect(rows.map((row) => row.taught_at)).toEqual([NOW]);
  });

  it('round-trips an oral reading, missed words and accuracy included', async () => {
    const readings = createOralReadingRepository({ db: database.pool, ids: sequentialUuids() });
    const missed = [
      { reference: 'ship', spoken: 'sip', result: 'substitution', confidence: 0.82 },
    ] as const;

    const saved = await readings.insert(reading({ missedWords: missed }));

    expect(await readings.listRecent(STUDENT_ID, 5)).toEqual([saved]);
    expect(saved).toMatchObject({ accuracy: 0.917, wcpm: 34, missedWords: missed });
  });

  it('erases a child from both per-child tables, and keeps a taught fact when its session goes', async () => {
    const events = createSessionEventRepository({
      db: database.pool,
      ids: sequentialUuids(),
      clock,
    });
    const teaching = await events.append({
      sessionId: SESSION_ID,
      actor: 'aria',
      kind: 'SAY',
      text: 'This is sh.',
      skillCode: 'PH.DIGRAPH',
      correct: null,
      latencyMs: null,
      evidence: {},
      payload: {},
    });
    await createStudentPhonicsRepository(database.pool).recordTaught({
      studentId: STUDENT_ID,
      patternId: pattern('DIGRAPH_SH').id,
      at: NOW,
      sourceEventId: teaching.id,
    });
    await createOralReadingRepository({ db: database.pool, ids: sequentialUuids() }).insert(
      reading({ sessionId: null }),
    );

    await database.pool.query('DELETE FROM session_event WHERE id = $1', [teaching.id]);
    const kept = await database.pool.query<{ source_event_id: string | null }>(
      'SELECT source_event_id FROM student_phonics',
    );
    expect(kept.rows).toEqual([{ source_event_id: null }]);

    await database.pool.query('DELETE FROM student WHERE id = $1', [STUDENT_ID]);
    const left = await database.pool.query<{ count: number }>(
      `SELECT (SELECT COUNT(*) FROM student_phonics)::int + (SELECT COUNT(*) FROM oral_reading)::int
         AS count`,
    );
    expect(left.rows[0]?.count).toBe(0);
    expect(await patterns.list()).toHaveLength(PHONICS_PATTERNS.length);
  });
});

function reading(
  overrides: Partial<Parameters<ReturnType<typeof createOralReadingRepository>['insert']>[0]> = {},
): Parameters<ReturnType<typeof createOralReadingRepository>['insert']>[0] {
  return {
    studentId: STUDENT_ID,
    sessionId: SESSION_ID,
    eventId: null,
    passageId: null,
    at: NOW,
    wcpm: 34,
    wcpmLower: 28,
    wcpmUpper: 40,
    accuracy: 0.917,
    confidence: 'adequate',
    speaker: 'expected',
    missedWords: [],
    durable: true,
    ...overrides,
  };
}
