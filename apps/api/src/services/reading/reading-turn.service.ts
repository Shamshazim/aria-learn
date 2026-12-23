import { z } from 'zod';

import type { Band, TutorInputEvent, TutorMove } from '@aria/shared';
import { readingDecision } from '@aria/tutor';

import { PHONICS_PATTERNS } from '@/curriculum/reading/phonics-patterns.data';
import { withTransaction } from '@/db/transaction';
import type { SessionEventRepository } from '@/repositories/session-event.repository';
import type { MoveFactory } from '@/services/moves/move-factory';
import type { SessionEventRecord } from '@/types/session';

import { readAloudMove } from './read-aloud-move';
import { readingMoves } from './reading-moves';

import type { ReadingOutcome, createAssessService } from './assess.service';
import type { createPassageService } from './passage.service';
import type { TaughtPatternsService } from './taught-patterns.service';
import type { Pool } from 'pg';

/**
 * P4-04: reading aloud as a turn. `start` puts a decodable passage on screen as a `LISTEN`
 * for reading aloud and records which passage it was. `answer` takes the `SPEECH_FINAL` that
 * follows: it is assessed, never graded as an answer, and the move after it is chosen by the
 * reading policy. Anything else returns null and goes to the tutor as usual.
 */
export type ReadingTurnService = Readonly<{
  start(
    input: Readonly<{ studentId: string; sessionId: string; target: string; band: Band }>,
  ): Promise<TutorMove | null>;
  answer(studentId: string, event: TutorInputEvent): Promise<readonly TutorMove[] | null>;
}>;

type Deps = Readonly<{
  pool: Pool;
  events: SessionEventRepository;
  passages: Pick<ReturnType<typeof createPassageService>, 'resolvePassage'>;
  assess: Pick<ReturnType<typeof createAssessService>, 'onReadAloudFinal'>;
  taught: Pick<TaughtPatternsService, 'taughtPatternsFor'>;
  moves(sessionId: string): MoveFactory;
}>;

/** What a read-aloud `LISTEN` keeps in its private evidence: the passage it showed. */
const listenEvidenceSchema = z.object({ passageId: z.string(), passageText: z.string().min(1) });

export function createReadingTurnService(deps: Deps): ReadingTurnService {
  return {
    start: async (input) => {
      const passage = await deps.passages.resolvePassage(input);
      if (passage === null) return null;
      const move = readAloudMove(deps.moves(input.sessionId), {
        skillId: skillOf(input.target),
        passage,
      });
      await deps.events.append(
        ariaRecord(input.sessionId, move, {
          passageId: passage.contentId,
          passageText: passage.text,
        }),
      );
      return move;
    },
    answer: (studentId, event) => answer(deps, studentId, event),
  };
}

async function answer(
  deps: Deps,
  studentId: string,
  event: TutorInputEvent,
): Promise<readonly TutorMove[] | null> {
  if (event.kind !== 'SPEECH_FINAL' || event.sessionId === undefined) return null;
  const sessionId = event.sessionId;
  const listen = openReadAloud(await deps.events.list(sessionId));
  if (listen === null) return null;
  const reading = event.reading;
  const speaker = reading?.speaker ?? 'expected';
  const child = await deps.events.append({
    sessionId,
    actor: 'child',
    kind: 'SPEECH_FINAL',
    text: event.text,
    skillCode: listen.skillCode,
    correct: null,
    latencyMs: null,
    evidence: { readAloud: true },
    payload: event,
  });
  const outcome = await deps.assess.onReadAloudFinal({
    studentId,
    sessionId,
    eventId: child.id,
    passageId: listen.passageId,
    passage: listen.passageText,
    words: reading?.words ?? [],
    onTaskMs: reading?.onTaskMs ?? 0,
    speaker,
  });
  return respond(deps, { studentId, sessionId, listen, speaker, outcome });
}

/** The reading policy's choice, as moves, recorded in the order they are said. */
async function respond(
  deps: Deps,
  input: Readonly<{
    studentId: string;
    sessionId: string;
    listen: OpenReadAloud;
    speaker: 'expected' | 'uncertain';
    outcome: ReadingOutcome;
  }>,
): Promise<readonly TutorMove[]> {
  const { outcome, listen, sessionId } = input;
  const taught = await deps.taught.taughtPatternsFor(input.studentId);
  const codes = new Set(taught.patterns.map((pattern) => pattern.code));
  const shared = outcome.sharedMiss;
  const decision = readingDecision({
    speaker: input.speaker,
    confidence: outcome.confidence,
    accuracy: outcome.evidence.accuracy,
    sharedMiss: shared === null ? null : { code: shared, taught: codes.has(shared) },
  });
  const built = readingMoves(deps.moves(sessionId), {
    decision,
    skillId: listen.skillCode,
    passage: listen.passageText,
    aligned: outcome.aligned,
  });
  await withTransaction(deps.pool, async (tx) => {
    const events = deps.events.withDb(tx);
    for (const move of built.moves) {
      const evidence =
        move.kind === 'LISTEN' && built.reread !== null
          ? { passageId: listen.passageId, passageText: built.reread }
          : { decision: decision.kind };
      await events.append(ariaRecord(sessionId, move, evidence));
    }
  });
  return built.moves;
}

type OpenReadAloud = Readonly<{ passageId: string; passageText: string; skillCode: string }>;

/** The latest thing Aria did, when it was a read-aloud `LISTEN` that recorded its passage. */
function openReadAloud(records: readonly SessionEventRecord[]): OpenReadAloud | null {
  const last = [...records].reverse().find((record) => record.actor === 'aria');
  if (
    last?.kind !== 'LISTEN' ||
    !('purpose' in last.payload) ||
    last.payload.purpose !== 'read_aloud'
  )
    return null;
  const evidence = listenEvidenceSchema.safeParse(last.evidence);
  if (!evidence.success) return null;
  return { ...evidence.data, skillCode: last.skillCode ?? 'PH.CVC' };
}

function ariaRecord(
  sessionId: string,
  move: TutorMove,
  evidence: Readonly<Record<string, unknown>>,
) {
  return {
    sessionId,
    actor: 'aria' as const,
    kind: move.kind,
    text: move.speech?.text ?? null,
    skillCode: 'skillId' in move && typeof move.skillId === 'string' ? move.skillId : null,
    correct: null,
    latencyMs: null,
    evidence,
    payload: move,
  };
}

function skillOf(target: string): string {
  return PHONICS_PATTERNS.find((pattern) => pattern.code === target)?.skillCode ?? 'PH.CVC';
}
