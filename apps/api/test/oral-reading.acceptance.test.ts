import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { createInventoryService } from '@/curriculum';
import { PASSAGE_BANK, bankContentId } from '@/curriculum/reading/passage-bank';
import { PHONICS_PATTERNS } from '@/curriculum/reading/phonics-patterns.data';
import { sequentialUuids, uuidGenerator } from '@/lib/ids';
import { createOralReadingRepository } from '@/repositories/oral-reading.repository';
import { createPassageRepository } from '@/repositories/passage.repository';
import { createPhonicsPatternRepository } from '@/repositories/phonics-pattern.repository';
import { createSessionEventRepository } from '@/repositories/session-event.repository';
import { createSkillStateRepository } from '@/repositories/skill-state.repository';
import { createStudentPhonicsRepository } from '@/repositories/student-phonics.repository';
import { createStudentRepository } from '@/repositories/student.repository';
import { spoken } from '@/services/reading/__fixtures__/readings.fixture';
import { createAssessService } from '@/services/reading/assess.service';
import { createPlacementService } from '@/services/reading/placement.service';
import { seedPassageBank } from '@/services/reading/seed-passages';
import { seedPhonicsPatterns } from '@/services/reading/seed-reading';
import { createTaughtPatternsService } from '@/services/reading/taught-patterns.service';
import { schedulerGraph } from '@/services/scheduler/scheduler-graph';

import { createTestDatabase, shouldSkipDatabaseTests } from './db.harness';
import { NOW, SESSION_ID, STUDENT_ID, seedFamily } from './memory-history.fixture';

import type { TestDatabase } from './db.harness';

/** P4-04 over real tables: only a trustworthy reading becomes evidence. */
const suite = shouldSkipDatabaseTests() ? describe.skip : describe;
const clock = { now: () => NOW };
const inventory = createInventoryService();
const PASSAGE = PASSAGE_BANK.find((item) => item.id === 'cvce-a-1');
const ANOTHER = PASSAGE_BANK.find((item) => item.id === 'cvce-a-2');

suite('P4-04 oral reading assessment', () => {
  let database: TestDatabase;
  let eventId: string;
  const logger = { error: vi.fn() };

  beforeAll(async () => {
    database = await createTestDatabase();
  }, 60_000);
  afterAll(async () => database.drop());
  beforeEach(async () => {
    await database.truncateAll();
    await seedFamily(database);
    const skills = createSkillStateRepository({ db: database.pool, clock });
    await skills.seed(inventory.listSkills(), []);
    await seedPhonicsPatterns(
      createPhonicsPatternRepository({ db: database.pool, ids: sequentialUuids() }),
      inventory.listSkills(),
    );
    await seedPassageBank(createPassageRepository({ db: database.pool, ids: sequentialUuids() }));
    const events = createSessionEventRepository({
      db: database.pool,
      ids: sequentialUuids(),
      clock,
    });
    eventId = (
      await events.append({
        sessionId: SESSION_ID,
        actor: 'child',
        kind: 'SPEECH_FINAL',
        text: null,
        skillCode: null,
        correct: null,
        latencyMs: null,
        evidence: {},
        payload: {},
      })
    ).id;
  });

  async function teachThrough(code: string): Promise<void> {
    const last = PHONICS_PATTERNS.find((pattern) => pattern.code === code);
    const stored = await createPhonicsPatternRepository({
      db: database.pool,
      ids: sequentialUuids(),
    }).list();
    const phonics = createStudentPhonicsRepository(database.pool);
    for (const pattern of stored.filter((item) => item.sortOrder <= (last?.sortOrder ?? 0))) {
      await phonics.recordTaught({
        studentId: STUDENT_ID,
        patternId: pattern.id,
        at: NOW,
        sourceEventId: null,
      });
    }
  }

  function assess() {
    const studentPhonics = createStudentPhonicsRepository(database.pool);
    return createAssessService({
      pool: database.pool,
      students: createStudentRepository({ db: database.pool, ids: sequentialUuids() }),
      taught: createTaughtPatternsService({ studentPhonics }),
      readings: createOralReadingRepository({ db: database.pool, ids: uuidGenerator }),
      studentPhonics,
      skills: createSkillStateRepository({ db: database.pool, clock }),
      passages: createPassageRepository({ db: database.pool, ids: sequentialUuids() }),
      graph: schedulerGraph(inventory.listSkills()),
      clock,
      logger,
    });
  }

  const read = (
    overrides: Partial<Parameters<ReturnType<typeof assess>['onReadAloudFinal']>[0]> = {},
  ) => {
    if (PASSAGE === undefined) throw new Error('no passage');
    return assess().onReadAloudFinal({
      studentId: STUDENT_ID,
      sessionId: SESSION_ID,
      eventId,
      passageId: bankContentId(PASSAGE.id),
      passage: PASSAGE.text,
      words: spoken(PASSAGE.text),
      onTaskMs: 30_000,
      speaker: 'expected',
      ...overrides,
    });
  };

  const count = async (sql: string): Promise<number> =>
    (await database.pool.query<{ count: number }>(sql)).rows[0]?.count ?? -1;

  it('stores an untrustworthy reading for the parent, linked to its event, and changes nothing else', async () => {
    await teachThrough('CVCE_A');
    const sibling = await read({ speaker: 'uncertain' });
    const quiet = await read({ words: spoken(PASSAGE?.text ?? '', { confidence: 0.3 }) });

    expect([sibling.evidence.durable, quiet.evidence.durable]).toEqual([false, false]);
    expect(await count('SELECT COUNT(*)::int AS count FROM oral_reading WHERE NOT durable')).toBe(
      2,
    );
    expect(
      await count(`SELECT COUNT(*)::int AS count FROM oral_reading WHERE event_id = '${eventId}'`),
    ).toBe(2);
    expect(await count('SELECT COUNT(*)::int AS count FROM skill_state')).toBe(0);
    expect(
      await count(
        'SELECT COUNT(*)::int AS count FROM student_phonics WHERE mastered_at IS NOT NULL',
      ),
    ).toBe(0);
  });

  it('turns a clean reading into skill evidence, and masters a pattern only on the second', async () => {
    await teachThrough('CVCE_A');
    const first = await read();
    expect(first.evidence.durable).toBe(true);
    expect(first.mastered).toEqual([]);
    const skills = await database.pool.query<{ skill_code: string }>(
      'SELECT skill_code FROM skill_state ORDER BY skill_code',
    );
    expect(skills.rows.map((row) => row.skill_code)).toEqual(
      expect.arrayContaining(['PH.SILENT_E', 'FL.WCPM.30']),
    );

    // The same passage again this session counts for fluency only, never for the pattern.
    expect((await read()).mastered).toEqual([]);
    if (ANOTHER === undefined) throw new Error('no second passage');
    const second = await read({
      passageId: bankContentId(ANOTHER.id),
      passage: ANOTHER.text,
      words: spoken(ANOTHER.text),
    });
    expect(second.mastered).toContain('CVCE_A');
    expect(
      await count(
        'SELECT COUNT(*)::int AS count FROM student_phonics WHERE mastered_at IS NOT NULL',
      ),
    ).toBeGreaterThan(0);
  });

  it('pulls a passage that made a child miss a pattern they were never taught', async () => {
    await teachThrough('CVC_SHORT_E');
    await read({ words: spoken(PASSAGE?.text ?? '', { say: { 1: 'mad' } }) });
    expect(logger.error).toHaveBeenCalled();
    expect(
      await count(
        'SELECT COUNT(*)::int AS count FROM content_item WHERE unverified_at IS NOT NULL',
      ),
    ).toBe(1);
  });

  it('refuses a reading with no passage id', async () => {
    await expect(read({ passageId: null })).rejects.toMatchObject({ status: 400 });
  });

  it('places a new child from durable readings only, and never over a taught set', async () => {
    const placement = createPlacementService({
      patterns: createPhonicsPatternRepository({ db: database.pool, ids: sequentialUuids() }),
      studentPhonics: createStudentPhonicsRepository(database.pool),
    });
    const rung = await placement.place(
      STUDENT_ID,
      [
        { rung: 1, durable: true, accuracy: 0.96 },
        { rung: 2, durable: true, accuracy: 0.91 },
        { rung: 3, durable: false, accuracy: 1 },
      ],
      NOW,
    );
    expect(rung).toBe(2);
    const rungTwo = PHONICS_PATTERNS.filter((pattern) => pattern.rung <= 2).length;
    expect(await count('SELECT COUNT(*)::int AS count FROM student_phonics')).toBe(rungTwo);
    expect(await placement.place(STUDENT_ID, [{ rung: 3, durable: true, accuracy: 1 }], NOW)).toBe(
      -1,
    );
  });
});
