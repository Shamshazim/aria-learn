import { describe, expect, it } from 'vitest';

import { createQualityGate } from '@/quality';
import type { ChildWritingRepository } from '@/repositories/child-writing.repository';
import type { InputSafetyResult } from '@/safety/flag.service';
import type { TutorSessionRecord } from '@/types/session';
import type { ChildWriting } from '@/types/writing';

import { createOneNoteService } from './one-note.service';
import { createWritingPromptService } from './prompt.service';
import { createWritingService } from './writing.service';

/** P4-07: the loop end to end in memory — prompt, draft, note, rewrite, acknowledgement. */
const STUDENT = '00000000-0000-4000-8000-000000000001';
const OTHER = '00000000-0000-4000-8000-000000000002';
const SESSION = '00000000-0000-4000-8000-0000000000a1';
const NOW = new Date('2026-12-21T10:00:00.000Z');

function memoryWritings(): ChildWritingRepository {
  const rows: ChildWriting[] = [];
  let next = 0;
  const repository: ChildWritingRepository = {
    withDb: () => repository,
    insert: (input) => {
      next += 1;
      const row: ChildWriting = {
        ...input,
        id: `00000000-0000-4000-8000-${String(next).padStart(12, '0')}`,
        ariaNote: null,
        ariaNoteReason: null,
        noteFocus: null,
        noteSource: null,
        revision: null,
        revisedAt: null,
        revisionAttempts: 0,
        acknowledgement: null,
        noticedChange: null,
        deletedAt: null,
      };
      rows.push(row);
      return Promise.resolve(row);
    },
    recordNote: (id, note) => {
      const index = rows.findIndex((row) => row.id === id);
      const row = rows[index];
      if (row !== undefined) {
        rows[index] = {
          ...row,
          ariaNote: note.note,
          ariaNoteReason: note.reason,
          noteFocus: note.focus,
          noteSource: note.source,
        };
      }
      return Promise.resolve();
    },
    recordRevision: (id, input) => {
      const index = rows.findIndex((row) => row.id === id);
      const row = rows[index];
      if (row === undefined) return Promise.resolve(null);
      const updated = {
        ...row,
        ...input,
        revisedAt: input.at,
        revisionAttempts: row.revisionAttempts + 1,
      };
      rows[index] = updated;
      return Promise.resolve(updated);
    },
    findById: (id) => Promise.resolve(rows.find((row) => row.id === id) ?? null),
    findLatest: (studentId) =>
      Promise.resolve(rows.filter((row) => row.studentId === studentId).at(-1) ?? null),
  };
  return repository;
}

function build(options: Readonly<{ band?: TutorSessionRecord['band']; crisis?: boolean }> = {}) {
  const writings = memoryWritings();
  const session: TutorSessionRecord = {
    id: SESSION,
    studentId: STUDENT,
    subject: 'writing',
    grade: options.band === 'early' ? '1' : '4',
    band: options.band ?? 'middle',
    startedAt: NOW,
    endedAt: null,
    endReason: null,
    plan: {},
    summary: null,
  };
  const safety: InputSafetyResult =
    options.crisis === true
      ? {
          safe: false,
          response: 'I am really glad you told me.',
          needsReview: false,
          flagId: '00000000-0000-4000-8000-0000000000f1',
        }
      : { safe: true };
  const service = createWritingService({
    sessions: { findById: (id) => Promise.resolve(id === SESSION ? session : null) },
    students: { findById: () => Promise.resolve(null) },
    writings,
    prompts: createWritingPromptService({ skills: { listForStudent: () => Promise.resolve([]) } }),
    notes: createOneNoteService({
      ai: null,
      gate: createQualityGate(() => ({ safe: true, categories: [] })),
      logger: { warn: () => undefined },
    }),
    safety: { check: () => Promise.resolve(safety) },
    clock: { now: () => NOW },
  });
  return { service, writings };
}

const DRAFT = 'I like dogs. I like cats. I like fish.';

async function drafted(service: ReturnType<typeof build>['service']) {
  const prompt = await service.prompt(STUDENT, SESSION);
  const result = await service.draft(STUDENT, {
    sessionId: SESSION,
    promptId: prompt.promptId,
    text: DRAFT,
  });
  if (result.kind !== 'note') throw new Error('expected a note');
  return result;
}

describe('the writing service (P4-07)', () => {
  it('picks the first rung of the band from skill state, and a reviewed prompt for it', async () => {
    const { service } = build();
    await expect(service.prompt(STUDENT, SESSION)).resolves.toMatchObject({
      skillCode: 'WR.SENTENCE',
      promptId: 'sentence-animal',
    });
  });

  it('answers a draft with exactly one note and one reason', async () => {
    const { service, writings } = build();
    const result = await drafted(service);
    expect(result).toMatchObject({ kind: 'note', focus: 'sentence_starts' });
    expect((await writings.findById(result.writingId))?.ariaNote).toBe(result.note);
  });

  it('keeps the draft as written and the rewrite beside it, naming the change', async () => {
    const { service, writings } = build();
    const { writingId } = await drafted(service);
    const revised = 'I like dogs. Cats are fun too. Fish swim all day.';
    await expect(
      service.revision(STUDENT, { sessionId: SESSION, writingId, text: revised }),
    ).resolves.toMatchObject({
      kind: 'acknowledged',
      acknowledgement: 'Your sentences start 3 different ways now.',
      noticedChange: true,
      next: 'done',
    });
    expect(await writings.findById(writingId)).toMatchObject({ draft: DRAFT, revision: revised });
  });

  it('offers the one thing again after an unchanged rewrite, then refuses a third', async () => {
    const { service } = build();
    const { writingId } = await drafted(service);
    const same = { sessionId: SESSION, writingId, text: DRAFT };
    await expect(service.revision(STUDENT, same)).resolves.toMatchObject({ next: 'retry' });
    await expect(service.revision(STUDENT, same)).resolves.toMatchObject({ next: 'switch' });
    await expect(service.revision(STUDENT, same)).rejects.toMatchObject({ status: 409 });
  });

  it('stores crisis writing linked to its flag, with no note, and never coaches it', async () => {
    const { service, writings } = build({ crisis: true });
    const prompt = await service.prompt(STUDENT, SESSION);
    const result = await service.draft(STUDENT, {
      sessionId: SESSION,
      promptId: prompt.promptId,
      text: DRAFT,
    });
    expect(result).toMatchObject({ kind: 'crisis', say: 'I am really glad you told me.' });
    expect(await writings.findById(result.writingId)).toMatchObject({
      ariaNote: null,
      safetyFlagId: '00000000-0000-4000-8000-0000000000f1',
    });
  });

  it('takes a rewrite only on the newest piece, and only the child’s own', async () => {
    const { service } = build();
    const first = await drafted(service);
    await drafted(service);
    await expect(
      service.revision(STUDENT, {
        sessionId: SESSION,
        writingId: first.writingId,
        text: 'New words here.',
      }),
    ).rejects.toMatchObject({ status: 409 });
    await expect(
      service.revision(OTHER, {
        sessionId: SESSION,
        writingId: first.writingId,
        text: 'New words.',
      }),
    ).rejects.toMatchObject({ status: 403 });
  });

  it('refuses a draft over the band limit with 413 and never truncates it', async () => {
    const { service, writings } = build();
    const prompt = await service.prompt(STUDENT, SESSION);
    await expect(
      service.draft(STUDENT, {
        sessionId: SESSION,
        promptId: prompt.promptId,
        text: 'a'.repeat(401),
      }),
    ).rejects.toMatchObject({ status: 413, code: 'WRITING_TOO_LONG' });
    expect(await writings.findLatest(STUDENT)).toBeNull();
  });

  it('is not for the early band, which writes with tiles', async () => {
    const { service } = build({ band: 'early' });
    await expect(service.prompt(STUDENT, SESSION)).rejects.toMatchObject({ status: 400 });
  });
});
