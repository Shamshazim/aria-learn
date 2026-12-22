import { describe, expect, it, vi } from 'vitest';

import { createAiClient, type SpendService } from '@/ai';
import type { LlmResponse } from '@/ai/provider';
import { createQualityGate } from '@/quality';

import { createOneNoteService, type NoteRequest } from './one-note.service';

/** P4-07: the note generator against the real AI client and gate, with a scripted model. */
const gate = createQualityGate(() => ({ safe: true, categories: [] }));
const noSpend: SpendService = {
  assertWithinCap: () => Promise.resolve(),
  record: () => Promise.resolve(),
  recordCachedHit: () => Promise.resolve(),
  report: () => Promise.resolve({ totalTodayUsd: 0, studentsAtCap: 0, students: [] }),
};

function scripted(replies: readonly unknown[]) {
  const requests: { user: string }[] = [];
  let call = 0;
  const answer = (): Promise<LlmResponse> => {
    const reply = replies[Math.min(call, replies.length - 1)];
    call += 1;
    if (reply instanceof Error) return Promise.reject(reply);
    return Promise.resolve({
      text: JSON.stringify(reply),
      endpointName: 'scripted',
      model: 'scripted',
      tokensIn: 0,
      tokensOut: 0,
      costUsd: 0,
      latencyMs: 0,
      finishReason: 'stop',
    });
  };
  // The provider is passed inline, as the adversarial harness does: only the AI client may
  // name the provider port (P0-14).
  const ai = createAiClient({
    provider: {
      complete: (request) => {
        requests.push({ user: request.user });
        return answer();
      },
      stream: async function* (request) {
        requests.push({ user: request.user });
        yield { kind: 'complete', response: await answer() } as const;
      },
    },
    accounting: noSpend,
    now: () => 0,
  });
  return { ai, requests };
}

const logger = { warn: vi.fn() };
const request: NoteRequest = {
  draft: 'We went to the beach. The sand was hot and the sea was cold and blue today.',
  prompt: 'Write three sentences about a place you like to visit.',
  band: 'middle',
  rung: 'WR.SENTENCES',
  studentId: '00000000-0000-4000-8000-000000000001',
  childName: 'Sam Rivers',
};
const ONE_NOTE = {
  focus: 'feelings',
  note: 'Add a sentence about how the hot sand felt to you.',
  reason: 'Feelings help your reader care about your day.',
};

describe('the one-note service (P4-07)', () => {
  it('returns the model note when it is one thing with one reason', async () => {
    const { ai } = scripted([ONE_NOTE]);
    const note = await createOneNoteService({ ai, gate, logger }).noteFor(request);
    expect(note).toEqual({ ...ONE_NOTE, source: 'model' });
  });

  it('rejects a two-note reply, asks once more, and uses the second when it is one thing', async () => {
    const twoNotes = { ...ONE_NOTE, note: 'Add a feeling. Use a capital for Beach.' };
    const { ai, requests } = scripted([twoNotes, ONE_NOTE]);
    const note = await createOneNoteService({ ai, gate, logger }).noteFor(request);
    expect(requests).toHaveLength(2);
    expect(note.source).toBe('model');
  });

  it('falls back to the reviewed note after two notes that grade or list', async () => {
    const graded = { ...ONE_NOTE, note: 'Good job, add a feeling.' };
    const { ai, requests } = scripted([graded, graded]);
    const note = await createOneNoteService({ ai, gate, logger }).noteFor(request);
    expect(requests).toHaveLength(2);
    expect(note).toMatchObject({ source: 'reviewed', focus: 'linking_words' });
  });

  it('uses the reviewed note for the obvious focus when the model is down, and logs it', async () => {
    const { ai } = scripted([new Error('provider down')]);
    const warn = vi.fn();
    const note = await createOneNoteService({ ai, gate, logger: { warn } }).noteFor({
      ...request,
      draft: 'I like dogs. I like cats. I like fish.',
    });
    expect(note).toMatchObject({ source: 'reviewed', focus: 'sentence_starts' });
    expect(warn).toHaveBeenCalledOnce();
  });

  it('works with no model at all', async () => {
    const note = await createOneNoteService({ ai: null, gate, logger }).noteFor(request);
    expect(note.source).toBe('reviewed');
  });

  it('holds the model to the obvious focus', async () => {
    const { ai } = scripted([ONE_NOTE, ONE_NOTE]);
    const note = await createOneNoteService({ ai, gate, logger }).noteFor({
      ...request,
      draft: 'I like dogs. I like cats. I like fish.',
    });
    expect(note).toMatchObject({ source: 'reviewed', focus: 'sentence_starts' });
  });

  it('never sends a private sentence or the child’s name to the model', async () => {
    const { ai, requests } = scripted([ONE_NOTE]);
    await createOneNoteService({ ai, gate, logger }).noteFor({
      ...request,
      draft: 'Sam Rivers went to the beach. I live at 12 Oak Street. The sand was hot.',
    });
    const sent = requests[0]?.user ?? '';
    expect(sent).not.toContain('Oak Street');
    expect(sent).not.toContain('Sam Rivers');
    expect(sent).toContain('The sand was hot.');
  });
});
