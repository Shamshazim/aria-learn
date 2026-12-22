import { PERSONAL_INFO_PATTERNS } from '@aria/tutor';

import type { AiClient } from '@/ai';
import type { Logger } from '@/lib/logger';
import { scrubLearnerContext, scrubTextForModel } from '@/privacy';
import type { QualityGate } from '@/quality';
import { passesGate } from '@/services/content/generate-text';
import type { WritingNote } from '@/types/writing';

import {
  FOCUSES,
  defaultFocus,
  obviousFocus,
  type Focus,
  type WritingBand,
  type WritingRung,
} from './focus-taxonomy';
import { noteFailures } from './note-gate';
import { analyseWriting } from './text-analysis';

/**
 * P4-07: Aria's one note on a draft. When a deterministic pre-check finds the obvious thing
 * (every sentence starts with the same word, no ending punctuation), the note is about that
 * and the model only words it. A model note must pass the writing gate (one thing, no grades)
 * and the P0-18 gate; one failure is regenerated, a second — or no model — falls back to the
 * reviewed note for the focus.
 */
export type NoteRequest = Readonly<{
  draft: string;
  prompt: string;
  band: WritingBand;
  rung: WritingRung;
  studentId: string;
  /** The child's name, so the scrubber can take it out of what the model sees. */
  childName: string;
  signal?: AbortSignal;
}>;

const ATTEMPTS = 2;

export function createOneNoteService(deps: {
  ai: Pick<AiClient, 'run'> | null;
  gate: QualityGate;
  logger: Pick<Logger, 'warn'>;
}): Readonly<{ noteFor(request: NoteRequest): Promise<WritingNote> }> {
  return {
    noteFor: async (request) => {
      const obvious = obviousFocus(analyseWriting(request.draft), request.band, request.rung);
      const fallback = obvious ?? defaultFocus(request.rung);
      if (deps.ai === null) return reviewed(fallback);
      for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
        try {
          const note = await modelNote(deps, request, obvious);
          if (note !== null) return note;
        } catch (error) {
          deps.logger.warn(
            { err: error, event: 'writing_note_model_failed' },
            'The writing note model failed; the reviewed note for the focus was used',
          );
          break;
        }
      }
      return reviewed(fallback);
    },
  };
}

/** A note the model wrote, or null when it broke a rule and the attempt does not count. */
async function modelNote(
  deps: Readonly<{ ai: Pick<AiClient, 'run'> | null; gate: QualityGate }>,
  request: NoteRequest,
  obvious: Focus | null,
): Promise<WritingNote | null> {
  if (deps.ai === null) return null;
  const allowed = FOCUSES.filter((focus) => focus.bands.includes(request.band));
  const context = scrubLearnerContext(
    { identifiers: { fullName: request.childName }, gradeBand: request.band },
    { pseudonym: 'omit' },
  );
  const result = await deps.ai.run(
    'writing-note',
    {
      context,
      prompt: request.prompt,
      draft: scrubTextForModel(context, withoutPersonalInfo(request.draft)),
      band: request.band,
      allowedFocuses: allowed.map((focus) => focus.id),
      ...(obvious === null ? {} : { focus: obvious.id }),
    },
    {
      studentId: request.studentId,
      ...(request.signal === undefined ? {} : { signal: request.signal }),
    },
  );
  const { focus, note, reason } = result.data;
  if (obvious !== null && focus !== obvious.id) return null;
  if (!allowed.some((item) => item.id === focus)) return null;
  if (noteFailures(note, reason).length > 0) return null;
  if (!passesGate(deps.gate, `${note} ${reason}`, request.band)) return null;
  return { focus, note, reason, source: 'model' };
}

function reviewed(focus: Focus): WritingNote {
  return { focus: focus.id, note: focus.note, reason: focus.reason, source: 'reviewed' };
}

/**
 * A sentence where the child gave an address, a phone number or their full name is stored as
 * written but never sent to a model vendor (P2H-05, P0-23). It is left out, not rewritten.
 */
export function withoutPersonalInfo(draft: string): string {
  return (
    draft
      .split(/(?<=[.!?])\s+|\n+/)
      .filter((sentence) => !PERSONAL_INFO_PATTERNS.some((rule) => rule.pattern.test(sentence)))
      .join(' ')
      .trim() || '(The child wrote something private here, which was left out.)'
  );
}
