import { randomUUID } from 'node:crypto';

import request, { type Response } from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import {
  PROTOCOL_VERSION,
  sessionStartResponseSchema,
  turnFrameSchema,
  type SessionStartResponse,
  type TurnFrame,
} from '@aria/shared';

import { sequentialUuids } from '@/lib/ids';
import { parseEnvelope } from '@/testing/envelope';

import { createTestDatabase, shouldSkipDatabaseTests } from './db.harness';
import {
  STREAMED_WORDS,
  createPhase1Fixture,
  type Phase1Fixture,
} from './phase1.acceptance.fixture';

import type { TestDatabase } from './db.harness';

/**
 * A streamed turn, sent the way the browser sends it (`apps/web/src/api/client.ts`).
 *
 * The unit tests each hold one piece: the controller's frames, the idempotency middleware, the
 * gated streamer. This is the one place they meet behind a real router and a real database,
 * which is where #62's bug lived — every piece was right and the browser's turn was refused.
 */
const suite = shouldSkipDatabaseTests() ? describe.skip : describe;

suite('A streamed turn, as the browser sends it', () => {
  let database: TestDatabase;

  beforeAll(async () => {
    database = await createTestDatabase();
  }, 60_000);
  beforeEach(async () => database.truncateAll());
  afterAll(async () => database.drop());

  it('speaks the reteach sentence by sentence, then closes with the same move', async () => {
    const fixture = await createPhase1Fixture(database, '4', sequentialUuids(), { browser: true });
    const sessionId = (await startSession(fixture)).session.sessionId;
    await streamTurn(fixture, sessionId, randomUUID()).expect(200);

    const response = await streamTurn(fixture, sessionId, randomUUID()).expect(200);

    expect(response.headers['content-type']).toContain('text/event-stream');
    const frames = framesOf(response);
    const segments = frames.flatMap((frame) => (frame.kind === 'MOVE_SEGMENT' ? [frame] : []));
    expect(segments.map((segment) => segment.text)).toEqual([
      'Look at the four.',
      'Count three more.',
    ]);
    // Both end in a full stop, so neither could be known to be the last when it left; the
    // closing frame is what ends the turn, not `isLast`.
    expect(segments.map((segment) => segment.index)).toEqual([0, 1]);
    // The closing frame is last, and its move is the one the sentences belonged to.
    const closing = frames.at(-1);
    if (closing?.kind !== 'TURN_MOVES') throw new Error('The stream did not end with the turn');
    const reteach = closing.turn.moves.find((move) => move.kind === 'RETEACH');
    expect(reteach).toMatchObject({
      id: segments[0]?.moveId,
      generationId: segments[0]?.generationId,
      speech: { text: STREAMED_WORDS.join('') },
    });
  });

  it('refuses a streamed turn that carries no idempotency key, before it says anything', async () => {
    const fixture = await createPhase1Fixture(database, '4', sequentialUuids(), { browser: true });
    const sessionId = (await startSession(fixture)).session.sessionId;

    const response = await request(fixture.app)
      .post('/api/v1/student/session/turn')
      .set('accept', 'text/event-stream')
      .send(confusedTurn(fixture, sessionId))
      .expect(400);

    expect(response.headers['content-type']).toContain('application/json');
  });

  it('releases the key once the stream ends, so a retry is not refused for a day', async () => {
    const fixture = await createPhase1Fixture(database, '4', sequentialUuids(), { browser: true });
    const sessionId = (await startSession(fixture)).session.sessionId;
    const key = randomUUID();
    const body = confusedTurn(fixture, sessionId);
    await streamTurn(fixture, sessionId, key, body).expect(200);

    const retry = await streamTurn(fixture, sessionId, key, body);

    expect(retry.status).toBe(200);
  });

  it('applies a turn once however often it arrives, and answers the copy with the same moves', async () => {
    const fixture = await createPhase1Fixture(database, '4', sequentialUuids(), { browser: true });
    const sessionId = (await startSession(fixture)).session.sessionId;
    const key = randomUUID();
    const body = confusedTurn(fixture, sessionId);
    const first = await streamTurn(fixture, sessionId, key, body).expect(200);

    const copy = await streamTurn(fixture, sessionId, key, body).expect(200);

    expect(closingMoves(copy)).toEqual(closingMoves(first));
    expect(closingMoves(first).map((move) => move.kind)).toContain('HINT');
    expect(await confusions(database, sessionId)).toBe(1);
  });

  it('still runs a new tap that reuses an old id, as a reloaded page can', async () => {
    const fixture = await createPhase1Fixture(database, '4', sequentialUuids(), { browser: true });
    const sessionId = (await startSession(fixture)).session.sessionId;
    const body = confusedTurn(fixture, sessionId);
    await streamTurn(fixture, sessionId, randomUUID(), body).expect(200);
    fixture.clock.advance(60_000);
    const event = { ...(body.event as object), at: fixture.clock.now().toISOString() };

    const later = await streamTurn(fixture, sessionId, randomUUID(), { ...body, event }).expect(
      200,
    );

    expect(closingMoves(later).map((move) => move.kind)).toContain('RETEACH');
    expect(await confusions(database, sessionId)).toBe(2);
  });
});

async function confusions(database: TestDatabase, sessionId: string): Promise<number | undefined> {
  const result = await database.pool.query<{ count: number }>(
    `SELECT COUNT(*)::int AS count FROM session_event
     WHERE session_id = $1 AND actor = 'child' AND kind = 'CONFUSED'`,
    [sessionId],
  );
  return result.rows[0]?.count;
}

function closingMoves(response: Response) {
  const closing = framesOf(response).at(-1);
  if (closing?.kind !== 'TURN_MOVES') throw new Error('The stream did not end with the turn');
  return closing.turn.moves;
}

async function startSession(fixture: Phase1Fixture): Promise<SessionStartResponse> {
  const response = await request(fixture.app)
    .post('/api/v1/student/session')
    .set('idempotency-key', randomUUID())
    .send({ subject: 'math', grade: '4', fromRecommendation: false })
    .expect(200);
  return parseEnvelope(sessionStartResponseSchema, response);
}

function streamTurn(
  fixture: Phase1Fixture,
  sessionId: string,
  key: string,
  body: Readonly<Record<string, unknown>> = confusedTurn(fixture, sessionId),
) {
  return request(fixture.app)
    .post('/api/v1/student/session/turn')
    .set('accept', 'text/event-stream')
    .set('idempotency-key', key)
    .send(body)
    .buffer(true)
    .parse((response, done) => {
      let text = '';
      response.setEncoding('utf8');
      response.on('data', (chunk: string) => {
        text += chunk;
      });
      response.on('end', () => {
        done(null, text);
      });
    });
}

function confusedTurn(
  fixture: Phase1Fixture,
  sessionId: string,
): Readonly<Record<string, unknown>> {
  return {
    protocolVersion: PROTOCOL_VERSION,
    sessionId,
    event: {
      id: fixture.ids.next(),
      at: fixture.clock.now().toISOString(),
      protocolVersion: PROTOCOL_VERSION,
      sessionId,
      kind: 'CONFUSED',
    },
  };
}

/** The frames as the browser's `readSse` sees them: `data:` lines, one JSON frame each. */
function framesOf(response: Response): TurnFrame[] {
  const text: unknown = response.body;
  if (typeof text !== 'string') throw new Error('The stream had no text body');
  return text
    .split('\n\n')
    .filter((block) => block.startsWith('data: '))
    .map((block) => turnFrameSchema.parse(JSON.parse(block.slice('data: '.length))));
}
