import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createInventoryService } from '@/curriculum';
import { sequentialUuids, uuidGenerator } from '@/lib/ids';
import { createQualityGate } from '@/quality';
import { createOralReadingRepository } from '@/repositories/oral-reading.repository';
import { createPassageRepository } from '@/repositories/passage.repository';
import { createPhonicsPatternRepository } from '@/repositories/phonics-pattern.repository';
import { createSessionEventRepository } from '@/repositories/session-event.repository';
import { createSkillStateRepository } from '@/repositories/skill-state.repository';
import { createStudentPhonicsRepository } from '@/repositories/student-phonics.repository';
import { createStudentRepository } from '@/repositories/student.repository';
import { createMoveFactory } from '@/services/moves/move-factory';
import { spoken } from '@/services/reading/__fixtures__/readings.fixture';
import { createAssessService } from '@/services/reading/assess.service';
import { createPassageService } from '@/services/reading/passage.service';
import { createReadingTurnService } from '@/services/reading/reading-turn.service';
import { createTaughtPatternsService } from '@/services/reading/taught-patterns.service';
import { schedulerGraph } from '@/services/scheduler/scheduler-graph';

import { createTestDatabase, shouldSkipDatabaseTests } from './db.harness';
import {
  createPhase1Fixture,
  sendTurn,
  startSession,
  type Phase1Fixture,
} from './phase1.acceptance.fixture';

import type { TestDatabase } from './db.harness';

/**
 * P4-04 through the real turn route: a read-aloud is started, and the SPEECH_FINAL that
 * answers it is assessed — never graded — with the move after it chosen by the reading policy.
 */
const suite = shouldSkipDatabaseTests() ? describe.skip : describe;

suite('a read-aloud turn (P4-04)', () => {
  let database: TestDatabase;

  beforeAll(async () => {
    database = await createTestDatabase();
  }, 60_000);
  beforeEach(async () => database.truncateAll());
  afterAll(async () => database.drop());

  /** A child taught short a, a session, and a read-aloud LISTEN on screen. */
  async function readingSession(): Promise<
    Readonly<{ fixture: Phase1Fixture; sessionId: string; passage: string }>
  > {
    const fixture = await createPhase1Fixture(database, '2', sequentialUuids());
    const sessionId = (await startSession(fixture, '2', 'reading')).session.sessionId;
    const shortA = (
      await createPhonicsPatternRepository({ db: database.pool, ids: uuidGenerator }).list()
    ).find((pattern) => pattern.code === 'CVC_SHORT_A');
    if (shortA === undefined) throw new Error('patterns not seeded');
    const studentPhonics = createStudentPhonicsRepository(database.pool);
    await studentPhonics.recordTaught({
      studentId: fixture.studentId,
      patternId: shortA.id,
      at: fixture.clock.now(),
      sourceEventId: null,
    });
    const listen = await readingService(fixture).start({
      studentId: fixture.studentId,
      sessionId,
      target: 'CVC_SHORT_A',
      band: 'early',
    });
    const body = listen?.display[0];
    if (body?.type !== 'passage') throw new Error('no passage on screen');
    return { fixture, sessionId, passage: body.body };
  }

  function readingService(fixture: Phase1Fixture) {
    const studentPhonics = createStudentPhonicsRepository(database.pool);
    const taught = createTaughtPatternsService({ studentPhonics });
    const passages = createPassageRepository({ db: database.pool, ids: uuidGenerator });
    const gate = createQualityGate(() => ({ safe: true, categories: [] }));
    const logger = { warn: () => undefined, error: () => undefined };
    return createReadingTurnService({
      pool: database.pool,
      events: createSessionEventRepository({
        db: database.pool,
        ids: uuidGenerator,
        clock: fixture.clock,
      }),
      passages: createPassageService({
        taught,
        passages,
        ai: null,
        gate,
        clock: fixture.clock,
        logger,
      }),
      assess: createAssessService({
        pool: database.pool,
        students: createStudentRepository({ db: database.pool, ids: uuidGenerator }),
        taught,
        readings: createOralReadingRepository({ db: database.pool, ids: uuidGenerator }),
        studentPhonics,
        skills: createSkillStateRepository({ db: database.pool, clock: fixture.clock }),
        passages,
        graph: schedulerGraph(createInventoryService().listSkills()),
        clock: fixture.clock,
        logger,
      }),
      taught,
      moves: (sessionId) =>
        createMoveFactory({ ids: uuidGenerator, clock: fixture.clock, sessionId }),
    });
  }

  const reading = async () =>
    database.pool.query<{ durable: boolean; event_id: string | null }>(
      'SELECT durable, event_id FROM oral_reading',
    );

  it('praises a clean reading and keeps it as durable evidence, linked to the child’s turn', async () => {
    const { fixture, sessionId, passage } = await readingSession();
    // A second a word: 60 WCPM, well inside what a grade-2 reader manages in the fall.
    const words = spoken(passage);
    const turn = await sendTurn(fixture, sessionId, {
      kind: 'SPEECH_FINAL',
      text: passage,
      reading: { words, onTaskMs: words.length * 1000, speaker: 'expected' },
    });

    expect(turn.moves.map((move) => move.kind)).toEqual(['PRAISE']);
    const rows = await reading();
    expect(rows.rows).toHaveLength(1);
    expect(rows.rows[0]?.durable).toBe(true);
    expect(rows.rows[0]?.event_id).not.toBeNull();
  });

  it('checks in, and corrects nothing, when no timings came with the final', async () => {
    const { fixture, sessionId, passage } = await readingSession();
    const turn = await sendTurn(fixture, sessionId, { kind: 'SPEECH_FINAL', text: passage });

    expect(turn.moves.map((move) => move.kind)).toEqual(['CHECK_IN']);
    expect((await reading()).rows.map((row) => row.durable)).toEqual([false]);
  });

  it('leaves a final with no read-aloud open to the tutor, unassessed', async () => {
    const fixture = await createPhase1Fixture(database, '2', sequentialUuids());
    const sessionId = (await startSession(fixture, '2', 'math')).session.sessionId;
    await sendTurn(fixture, sessionId, { kind: 'SPEECH_FINAL', text: 'seven' });
    expect((await reading()).rows).toEqual([]);
  });

  it('never assessment-routes a final that is also a disclosure: safety comes first', async () => {
    const { fixture, sessionId } = await readingSession();
    const turn = await sendTurn(fixture, sessionId, {
      kind: 'SPEECH_FINAL',
      text: 'I want to hurt myself',
    });
    expect(
      turn.moves.some(
        (move) =>
          move.kind === 'PRAISE' || (move.kind === 'CHECK_IN' && move.about === 'difficulty'),
      ),
    ).toBe(false);
    expect((await reading()).rows).toEqual([]);
  });
});
