import { describe, expect, it } from 'vitest';

import {
  PROTOCOL_VERSION,
  sessionIdSchema,
  tutorInputEventSchema,
  tutorMoveSchema,
} from '@aria/shared';
import type { CommittedTurn } from '@aria/tutor';

import { createIntentClassifier } from '@/ai/intent/model-intent.classifier';
import { fixedClock } from '@/lib/clock';
import { scrubLearnerContext } from '@/privacy';
import type { ArithmeticProblem } from '@/quality/arithmetic';
import type { ApiModelContext } from '@/services/content/turn-content.service';
import type { ProcedureStepTarget } from '@/services/content/turn-content.types';
import type { AskRecord } from '@/services/tutor/answer-target';
import { askedStep, isStepAnswer, stepCount } from '@/services/tutor/procedure-context';
import { consecutiveStuck, procedureStepsRight } from '@/services/tutor/session-counters';
import { createTutorService } from '@/services/tutor/tutor.service';
import type { SessionEventRecord } from '@/types/session';

/**
 * P3-08-F1: an answer to one step of 157 ÷ 4 is graded against that step, recorded as a step,
 * and counted as one — never as a right answer on the item.
 */
const NOW = new Date('2026-11-30T15:00:00.000Z');
const SESSION_ID = sessionIdSchema.parse('00000000-0000-4000-8000-000000000f01');
const DIVISION: ArithmeticProblem = {
  skillCode: 'DIV.LONG',
  kind: 'division',
  left: '157',
  right: '4',
};

async function grade(text: string, step: ProcedureStepTarget | null) {
  const committed: CommittedTurn[] = [];
  const service = createTutorService({
    ports: {
      loadContext: () => Promise.resolve(context(step)),
      resolveContent: () => Promise.resolve({ moves: [], privateEvidence: {} }),
      commit: (turn) => {
        committed.push(turn);
        return Promise.resolve();
      },
    },
    clock: fixedClock(NOW),
    sessionLimitMs: () => 20 * 60_000,
    requireOwnership: () => Promise.resolve(),
    latestMoveId: () => Promise.resolve(null),
    resyncAnswer: () => Promise.resolve(null),
    logger: { info: () => undefined },
    intent: createIntentClassifier({ ai: null }),
    planner: ({ fallback }) => Promise.resolve(fallback),
  });
  await service.handle(
    'student-1',
    tutorInputEventSchema.parse({
      id: 'event-1',
      at: NOW.toISOString(),
      protocolVersion: PROTOCOL_VERSION,
      sessionId: SESSION_ID,
      kind: 'ANSWER',
      respondsTo: 'ask-1',
      text,
    }),
  );
  const turn = committed.at(-1);
  if (turn === undefined) throw new Error('the turn never committed');
  return turn;
}

function context(step: ProcedureStepTarget | null) {
  return {
    session: {
      id: SESSION_ID,
      studentId: 'student-1',
      subject: 'math',
      grade: '4' as const,
      band: 'middle' as const,
      skillCode: 'DIV.LONG',
      startedAt: new Date('2026-11-30T14:55:00.000Z'),
      attempts: 1,
      consecutiveWrong: 1,
      consecutiveSilences: 0,
      consecutiveStuck: 1,
      correctStreak: 0,
      nextTopic: null,
      repeatedMisconception: null,
      lastApproach: 'point-to-step',
      unmetPrerequisite: null,
      procedureSteps: 4,
      procedureStepsRight: step === null ? 0 : step.index - 1,
    },
    modelContext: {
      scrubbed: scrubLearnerContext(
        { identifiers: {}, gradeBand: 'middle' },
        { pseudonym: 'omit' },
      ),
      answerKey: '39 r 1',
      latestQuestion: 'What is 157 divided by 4?',
      estimatedTokens: 0,
      retrievedFactIds: [],
      recentContentItemIds: [],
      recentIntents: [],
      arithmeticProblem: DIVISION,
      procedureStep: step,
      lesson: null,
      completionOnly: false,
      latestAsk: null,
    } satisfies ApiModelContext,
    recentKinds: [],
  };
}

describe('grading an answer to one step', () => {
  it('grades a right step as right, about that step, and keeps the item open', async () => {
    const turn = await grade('3', { index: 1, answer: '3' });

    expect(turn.decision.graded).toMatchObject({ correct: true, step: 1, misconception: null });
    expect(turn.plan).toMatchObject({ kind: 'HINT', approach: 'point-to-step' });
  });

  it('grades a wrong step as wrong, about that step', async () => {
    const turn = await grade('8', { index: 3, answer: '9' });

    expect(turn.decision.graded).toMatchObject({ correct: false, step: 3 });
  });

  it('accepts the whole answer whenever it comes, and closes the item', async () => {
    const turn = await grade('39 r 1', { index: 2, answer: '3' });

    expect(turn.decision.graded?.correct).toBe(true);
    expect(turn.decision.graded?.step).toBeUndefined();
    expect(turn.plan.kind).toBe('PRAISE');
  });

  it('grades against the whole item when no step was asked', async () => {
    const turn = await grade('3', null);

    expect(turn.decision.graded).toMatchObject({ correct: false });
    expect(turn.decision.graded?.step).toBeUndefined();
  });
});

function ask(
  seq: number,
  evidence: Readonly<Record<string, unknown>>,
  itemId = 'item-1',
): AskRecord {
  const move = tutorMoveSchema.parse({
    id: `ask-${String(seq)}`,
    at: NOW.toISOString(),
    protocolVersion: PROTOCOL_VERSION,
    kind: 'ASK',
    skillId: 'DIV.LONG',
    itemId,
    attempt: 1,
    speech: { text: 'What is 157 divided by 4?' },
    display: [],
    expects: 'text',
  });
  if (move.kind !== 'ASK') throw new Error('not an ASK');
  return { ...record({ seq, actor: 'aria', kind: 'ASK', evidence, payload: move }), ask: move };
}

type RecordInput = Readonly<{
  seq: number;
  actor: 'aria' | 'child';
  kind: string;
  evidence: Readonly<Record<string, unknown>>;
  payload?: SessionEventRecord['payload'];
  correct?: boolean | null;
}>;

function record(input: RecordInput): SessionEventRecord {
  return {
    id: `event-${String(input.seq)}`,
    sessionId: SESSION_ID,
    seq: input.seq,
    at: NOW,
    actor: input.actor,
    kind: input.kind,
    text: null,
    skillCode: 'DIV.LONG',
    correct: input.correct ?? null,
    latencyMs: null,
    evidence: input.evidence,
    payload: input.payload ?? {},
  };
}

/** A child's answer on the item: `correct` as the commit writes it, `evidence` for a step. */
function answer(
  seq: number,
  correct: boolean | null,
  evidence: Readonly<Record<string, unknown>> = {},
): SessionEventRecord {
  return record({ seq, actor: 'child', kind: 'ANSWER', evidence, correct });
}

describe('the step an asking points at', () => {
  it('reads the step from a step hint, with that step’s answer', () => {
    expect(askedStep(ask(5, { approach: 'point-to-step', procedureStep: 3 }), DIVISION)).toEqual({
      index: 3,
      answer: '9',
    });
  });

  it('has no step after a reteach, or past the end of the method', () => {
    expect(askedStep(ask(5, { approach: 'visual-model', procedureStep: 3 }), DIVISION)).toBeNull();
    expect(askedStep(ask(5, { approach: 'point-to-step', procedureStep: 9 }), DIVISION)).toBeNull();
    expect(askedStep(null, DIVISION)).toBeNull();
  });

  it('counts the steps of the method, and none for an item without one', () => {
    expect(stepCount(DIVISION)).toBe(4);
    expect(stepCount(null)).toBe(0);
  });

  it('accepts a step answer however it is spaced or padded, and nothing else', () => {
    const step = { index: 4, answer: '1' };
    expect([' 1 ', '01', '1.0'].map((answer) => isStepAnswer(answer, step))).toEqual([
      true,
      true,
      true,
    ]);
    expect(['', 'one hundred', '2'].map((answer) => isStepAnswer(answer, step))).toEqual([
      false,
      false,
      false,
    ]);
  });
});

describe('the counters over a stepped item', () => {
  // The whole item wrong, steps 1 and 2 right, step 3 wrong.
  const records = [
    ask(1, {}),
    answer(2, false),
    ask(3, { approach: 'point-to-step', procedureStep: 1 }),
    answer(4, null, { stepReached: 1, stepCorrect: true }),
    ask(5, { approach: 'point-to-step', procedureStep: 2 }),
    answer(6, null, { stepReached: 2, stepCorrect: true }),
    ask(7, { approach: 'point-to-step', procedureStep: 3 }),
    answer(8, false, { stepReached: 3, stepCorrect: false }),
  ];

  it('counts the right steps on the item', () => {
    expect(procedureStepsRight(records)).toBe(2);
  });

  it('counts the stuck turns, which right steps neither add to nor clear', () => {
    expect(consecutiveStuck(records)).toBe(2);
  });

  it('starts both again on a new item', () => {
    const next = [...records, ask(9, {}, 'item-2')];
    expect([procedureStepsRight(next), consecutiveStuck(next)]).toEqual([0, 0]);
  });
});
