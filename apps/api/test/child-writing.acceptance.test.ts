import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { writingResponseSchema, type WritingResponse } from '@aria/shared';

import { sequentialUuids } from '@/lib/ids';
import { parseEnvelope } from '@/testing/envelope';

import { createTestDatabase, shouldSkipDatabaseTests } from './db.harness';
import { createPhase1Fixture, startSession, type Phase1Fixture } from './phase1.acceptance.fixture';

import type { TestDatabase } from './db.harness';

/**
 * P4-07 through the real router and tables. The recorded model in this fixture has no answer
 * for `writing-note`, so every draft here gets the reviewed note for its focus — the path a
 * child takes when the model is down.
 */
const suite = shouldSkipDatabaseTests() ? describe.skip : describe;

suite('the writing coach (P4-07)', () => {
  let database: TestDatabase;

  beforeAll(async () => {
    database = await createTestDatabase();
  }, 60_000);
  beforeEach(async () => database.truncateAll());
  afterAll(async () => database.drop());

  const write = async (fixture: Phase1Fixture, body: object): Promise<WritingResponse> =>
    parseEnvelope(
      writingResponseSchema,
      await request(fixture.app).post('/api/v1/student/writing').send(body).expect(200),
    );

  it('runs prompt, draft, one note, rewrite and acknowledgement, keeping both versions', async () => {
    const fixture = await createPhase1Fixture(database, '4', sequentialUuids());
    const sessionId = (await startSession(fixture, '4', 'writing')).session.sessionId;

    const prompt = await write(fixture, { phase: 'prompt', sessionId });
    if (prompt.kind !== 'prompt') throw new Error('expected a prompt');
    expect(prompt.skillCode).toBe('WR.SENTENCE');

    const draft = 'I like dogs. I like cats. I like fish.';
    const note = await write(fixture, {
      phase: 'draft',
      sessionId,
      promptId: prompt.promptId,
      text: draft,
    });
    expect(note).toMatchObject({ kind: 'note', focus: 'sentence_starts' });
    if (note.kind !== 'note') throw new Error('expected a note');

    const revision = 'I like dogs. Cats are fun too. Fish swim all day.';
    const acknowledged = await write(fixture, {
      phase: 'revision',
      sessionId,
      writingId: note.writingId,
      text: revision,
    });
    expect(acknowledged).toMatchObject({
      kind: 'acknowledged',
      acknowledgement: 'Your sentences start 3 different ways now.',
      noticedChange: true,
    });

    const stored = await database.pool.query<{
      draft: string;
      revision: string;
      note_source: string;
    }>('SELECT draft, revision, note_source FROM child_writing WHERE id = $1', [note.writingId]);
    expect(stored.rows).toEqual([{ draft, revision, note_source: 'reviewed' }]);
  });

  it('refuses empty writing with 400 and long writing with 413', async () => {
    const fixture = await createPhase1Fixture(database, '4', sequentialUuids());
    const sessionId = (await startSession(fixture, '4', 'writing')).session.sessionId;
    const prompt = await write(fixture, { phase: 'prompt', sessionId });
    if (prompt.kind !== 'prompt') throw new Error('expected a prompt');
    const send = (text: string) =>
      request(fixture.app)
        .post('/api/v1/student/writing')
        .send({ phase: 'draft', sessionId, promptId: prompt.promptId, text });

    await send('   ').expect(400);
    const long = await send('word '.repeat(100)).expect(413);
    expect(long.body).toMatchObject({ error: { code: 'WRITING_TOO_LONG' } });
  });

  it('caps a piece at two rewrites in the table itself, and erases writing with the child', async () => {
    const fixture = await createPhase1Fixture(database, '4', sequentialUuids());
    const sessionId = (await startSession(fixture, '4', 'writing')).session.sessionId;
    const prompt = await write(fixture, { phase: 'prompt', sessionId });
    if (prompt.kind !== 'prompt') throw new Error('expected a prompt');
    const note = await write(fixture, {
      phase: 'draft',
      sessionId,
      promptId: prompt.promptId,
      text: 'A dog ran.',
    });
    if (note.kind !== 'note') throw new Error('expected a note');

    await expect(
      database.pool.query('UPDATE child_writing SET revision_attempts = 3 WHERE id = $1', [
        note.writingId,
      ]),
    ).rejects.toThrow(/check/i);

    await database.pool.query('DELETE FROM student WHERE id = $1', [fixture.studentId]);
    const left = await database.pool.query<{ count: number }>(
      'SELECT COUNT(*)::int AS count FROM child_writing',
    );
    expect(left.rows[0]?.count).toBe(0);
  });
});
