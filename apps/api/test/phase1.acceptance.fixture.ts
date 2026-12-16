import { setImmediate } from 'node:timers/promises';

import request, { type Response } from 'supertest';

import {
  PROTOCOL_VERSION,
  arrivalResponseSchema,
  sessionStartResponseSchema,
  turnResponseSchema,
  type Grade,
  type ArrivalResponse,
  type SessionStartResponse,
  type TutorMove,
  type TurnResponse,
} from '@aria/shared';

import { createAiClient, createGatedStreamer, type SpendService } from '@/ai';
import type { LlmProvider, LlmRequest, LlmResponse } from '@/ai/provider';
import { createApp } from '@/app';
import { loadConfig } from '@/config';
import type { IdGenerator } from '@/lib/ids';
import { createLogger } from '@/lib/logger';
import { createMetrics } from '@/observability/metrics';
import { createPhase1Runtime } from '@/phase1/runtime';
import type { QualityGate } from '@/quality';
import { createIdempotencyRepository } from '@/repositories/idempotency.repository';
import { createParentRepository } from '@/repositories/parent.repository';
import { createPostgresRateLimitStore } from '@/repositories/rate-limit.repository';
import { createStudentRepository } from '@/repositories/student.repository';
import { createSegmentBus } from '@/services/content/segment-bus';
import { parseEnvelope } from '@/testing/envelope';

import { databaseUrl } from './db.harness';

import type { TestDatabase } from './db.harness';
import type { Express } from 'express';

const START = new Date('2026-08-24T20:00:00.000Z');

export async function createPhase1Fixture(
  database: TestDatabase,
  grade: Grade,
  ids: IdGenerator,
  options: Readonly<{ browser?: boolean }> = {},
): Promise<Phase1Fixture> {
  const clock = mutableClock(START);
  const parents = createParentRepository({ db: database.pool, ids });
  const students = createStudentRepository({ db: database.pool, ids });
  const parent = await parents.insert({
    email: `${ids.next()}@example.test`,
    displayName: 'Parent',
  });
  const student = await students.insert({ parentId: parent.id, displayName: 'Sam', grade });
  const spend = noSpend();
  // P2H-12: the demo student, asked for the way the product now demands — development plus
  // the explicit flag. These acceptance tests are about what a session does, not about how a
  // child signs in; `auth/` has its own tests, and `config` refuses this pair in production.
  const config = loadConfig(
    {
      NODE_ENV: 'development',
      DATABASE_URL: requiredDatabaseUrl(),
      LOG_LEVEL: 'silent',
      ALLOW_DEMO_STUDENT: 'true',
      ARIA_DEMO_STUDENT_ID: student.id,
    },
    'test',
  );
  const logger = createLogger({ level: 'silent' });
  const background = trackedBackgroundTasks();
  const metrics = createMetrics();
  const provider = recordedProvider();
  const browser = options.browser === true;
  const phase1 = await createPhase1Runtime({
    pool: database.pool,
    ai: createAiClient({ provider, accounting: spend, now: () => 0 }),
    spend,
    config,
    ids,
    clock,
    logger,
    metrics,
    scheduleBackground: background.schedule,
    ...(browser ? browserStreaming(provider, spend) : {}),
  });
  return {
    app: createApp({
      config,
      logger,
      clock,
      ids,
      student: phase1.student,
      ...(browser ? browserReplay(database) : {}),
    }),
    studentId: student.id,
    ids,
    clock,
    waitForBackground: background.wait,
  };
}

/**
 * P2H-07: what lets a turn stream, built as `server.compose.ts` builds it. The browser wiring is
 * off unless a test asks for it, so the Phase 1 tests keep their plain JSON turns.
 */
function browserStreaming(provider: LlmProvider, spend: SpendService) {
  return {
    gatedStreamer: (gate: QualityGate) =>
      createGatedStreamer({ provider, gate, now: () => 0, callNow: () => 0, accounting: spend }),
    segments: createSegmentBus(),
  };
}

/** X-05: a write needs an idempotency key, and a turn has a rate limit, as in production. */
function browserReplay(database: TestDatabase) {
  return {
    idempotency: createIdempotencyRepository(database.pool),
    rateLimitStore: createPostgresRateLimitStore(database.pool),
  };
}

type MutableClock = Readonly<{ now(): Date; advance(milliseconds: number): void }>;
export type Phase1Fixture = Readonly<{
  app: Express;
  studentId: string;
  ids: IdGenerator;
  clock: MutableClock;
  waitForBackground(): Promise<void>;
}>;

export async function startSession(
  fixture: Phase1Fixture,
  grade: Grade,
  subject: string,
): Promise<SessionStartResponse> {
  const response = await request(fixture.app)
    .post('/api/v1/student/session')
    .send({ subject, grade, fromRecommendation: false })
    .expect(200);
  return parseEnvelope(sessionStartResponseSchema, response);
}

export async function sendTurn(
  fixture: Phase1Fixture,
  sessionId: string,
  payload: Readonly<Record<string, unknown>>,
): Promise<TurnResponse> {
  const response = await request(fixture.app)
    .post('/api/v1/student/session/turn')
    .send({
      protocolVersion: PROTOCOL_VERSION,
      sessionId,
      event: {
        id: fixture.ids.next(),
        at: fixture.clock.now().toISOString(),
        protocolVersion: PROTOCOL_VERSION,
        sessionId,
        ...payload,
      },
    });
  if (response.status !== 200) {
    throw new Error(`turn returned ${String(response.status)}: ${response.text}`);
  }
  return parseEnvelope(turnResponseSchema, response);
}

export function parseArrival(response: Response): ArrivalResponse {
  return parseEnvelope(arrivalResponseSchema, response);
}

export function requireAsk(moves: readonly TutorMove[]): Extract<TutorMove, { kind: 'ASK' }> {
  const ask = moves.find((move) => move.kind === 'ASK');
  if (ask?.kind !== 'ASK') throw new Error('Expected the tutor to continue with an ASK');
  return ask;
}

/**
 * The key the server recorded for an item, read back from its private evidence.
 *
 * P2H-10 made arithmetic items generated rather than a fixed bank of six, so a test that
 * wants to answer *correctly* has to ask what the item's answer actually is. The key never
 * travels to the browser, so the evidence row is the only honest place to read it.
 */
export async function answerKeyFor(
  database: TestDatabase,
  sessionId: string,
  moveId: string,
): Promise<string> {
  const result = await database.pool.query<{ answerKey: string | null }>(
    `SELECT evidence ->> 'answerKey' AS "answerKey" FROM session_event
     WHERE session_id = $1 AND actor = 'aria' AND kind = 'ASK' AND payload ->> 'id' = $2`,
    [sessionId, moveId],
  );
  const key = result.rows[0]?.answerKey;
  if (key == null) throw new Error(`No recorded answer key for ask ${moveId}`);
  return key;
}

export async function waitForFact(database: TestDatabase, studentId: string): Promise<string> {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const result = await database.pool.query<{ id: string }>(
      'SELECT id FROM learner_fact WHERE student_id = $1 ORDER BY last_confirmed_at DESC LIMIT 1',
      [studentId],
    );
    if (result.rows[0] !== undefined) return result.rows[0].id;
    await setImmediate();
  }
  throw new Error('Consolidation did not write an evidence-backed fact');
}

function mutableClock(start: Date) {
  let current = start;
  return {
    now: () => current,
    advance: (milliseconds: number) => {
      current = new Date(current.getTime() + milliseconds);
    },
  };
}

function noSpend(): SpendService {
  return {
    assertWithinCap: () => Promise.resolve(),
    record: () => Promise.resolve(),
    recordCachedHit: () => Promise.resolve(),
    report: () => Promise.resolve({ totalTodayUsd: 0, studentsAtCap: 0, students: [] }),
  };
}

function trackedBackgroundTasks(): Readonly<{
  schedule(task: () => Promise<void>): void;
  wait(): Promise<void>;
}> {
  const pending: Promise<void>[] = [];
  return {
    schedule: (task) => {
      pending.push(task());
    },
    wait: async () => {
      await Promise.all(pending);
    },
  };
}

function recordedProvider(): LlmProvider {
  const complete = (input: LlmRequest): Promise<LlmResponse> => Promise.resolve(responseFor(input));
  return {
    complete,
    stream: async function* (input) {
      if (input.accounting?.promptName === 'respond-stream') {
        // Aria's own words arrive in pieces that do not line up with sentences, as a model's do.
        for (const text of STREAMED_WORDS) yield { kind: 'text', text } as const;
        yield { kind: 'complete', response: { ...recorded(STREAMED_WORDS.join('')) } } as const;
        return;
      }
      yield { kind: 'complete', response: await complete(input) } as const;
    },
  };
}

/** What the recorded model says when a turn is streamed; two sentences, split mid-word. */
export const STREAMED_WORDS = ['Look at the fo', 'ur. Count three', ' more.'] as const;

function responseFor(request: LlmRequest): LlmResponse {
  const name = request.accounting?.promptName;
  const data =
    name === 'memory-proposals'
      ? { proposals: [] }
      : name === 'practice-item'
        ? { prompt: 'What word is cat?', answer: 'cat' }
        : name === 'explain'
          ? {
              explanation: request.user.includes('visual-model')
                ? 'Look at four. Count three more.'
                : 'Start at four. Add three.',
            }
          : name === 'hint'
            ? { hint: 'Look and count again.' }
            : { verdict: 'safe' };
  return recorded(JSON.stringify(data));
}

function recorded(text: string): LlmResponse {
  return {
    text,
    endpointName: 'recorded',
    model: 'recorded',
    tokensIn: 0,
    tokensOut: 0,
    costUsd: 0,
    latencyMs: 0,
    finishReason: 'stop',
  };
}

function requiredDatabaseUrl(): string {
  const url = databaseUrl();
  if (url === undefined) throw new Error('DATABASE_URL is required for Phase 1 acceptance');
  return url;
}
