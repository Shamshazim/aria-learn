import { describe, expect, it } from 'vitest';

import {
  PROTOCOL_VERSION,
  SKIP_REASONS,
  tutorInputEventSchema,
  type TutorInputEvent,
} from '@aria/shared';

import { createTeachingPolicy } from './teaching-policy';

import type { LoadedTurnContext, PolicyDecision, SessionSnapshot } from '../types';

/**
 * P3-08-F1: an answer to one step of a written method is graded against that step. A right
 * step is acknowledged and the next one asked; the item closes only on the whole answer.
 */
const AT = '2026-11-30T20:00:00.000Z';

function event(fields: Readonly<Record<string, unknown>>): TutorInputEvent {
  return tutorInputEventSchema.parse({
    id: 'event-1',
    at: AT,
    protocolVersion: PROTOCOL_VERSION,
    ...fields,
  });
}

const ANSWER = event({ kind: 'ANSWER', respondsTo: 'ask-1', text: '3' });

function context(session: Partial<SessionSnapshot>): LoadedTurnContext<null> {
  return {
    session: {
      id: 'session-1',
      studentId: 'student-1',
      subject: 'arithmetic',
      grade: '4',
      band: 'middle',
      skillCode: 'DIV.LONG',
      startedAt: new Date('2026-11-30T19:58:00.000Z'),
      attempts: 0,
      consecutiveWrong: 1,
      consecutiveSilences: 0,
      consecutiveStuck: 1,
      correctStreak: 2,
      repeatedMisconception: null,
      lastApproach: 'point-to-step',
      unmetPrerequisite: 'DIV.FACT.10',
      nextTopic: 'DIV.REMAINDER',
      procedureSteps: 4,
      ...session,
    },
    modelContext: null,
    recentKinds: [],
  };
}

type Graded = NonNullable<PolicyDecision['graded']>;

const policy = (graded: () => Graded) =>
  createTeachingPolicy<null>({
    gradeAnswer: graded,
    sessionLimitMs: () => 20 * 60_000,
    now: () => new Date(AT),
  });

const stepRight = (step: number) => policy(() => ({ correct: true, misconception: null, step }));

describe('answers to the steps of a procedure (P3-08-F1)', () => {
  it('meets a right step with the next step, not praise and not a new item', () => {
    // 157 ÷ 4: a wrong answer to the whole item, then step 1 right.
    const decision = stepRight(1)(context({}), ANSWER);

    expect(decision.defaultPlan).toMatchObject({
      kind: 'HINT',
      approach: 'point-to-step',
      evidence: { procedureStep: 2, stepReached: 1, stepCorrect: true, stuckOnItem: 1 },
    });
    expect(decision.decisive).toBe(true);
    expect(decision.allowedMoves).toEqual(['HINT']);
  });

  it('does not count a right step towards mastering the topic', () => {
    // Two right answers on the skill already: a third *item* would move on; a step must not.
    const decision = stepRight(2)(
      context({ consecutiveStuck: 1, procedureStepsRight: 1, correctStreak: 2 }),
      ANSWER,
    );

    expect(decision.defaultPlan.kind).toBe('HINT');
    expect(decision.reasons).not.toContain('mastered_topic');
  });

  it('asks for the whole answer once the last step is right', () => {
    const decision = stepRight(4)(context({ consecutiveStuck: 1, procedureStepsRight: 3 }), ANSWER);

    expect(decision.defaultPlan).toMatchObject({
      kind: 'HINT',
      approach: 'whole-answer',
      evidence: { stepReached: 4, stepCorrect: true },
    });
    expect(decision.allowedMoves).not.toContain('REVEAL');
  });

  it('closes the item on the whole answer, with praise', () => {
    const decision = policy(() => ({ correct: true, misconception: null }))(
      context({ consecutiveStuck: 1, procedureStepsRight: 4, correctStreak: 0 }),
      ANSWER,
    );

    expect(decision.defaultPlan.kind).toBe('PRAISE');
  });

  it('names the step a child stalls on: steps 1 and 2 right, step 3 wrong', () => {
    const decision = policy(() => ({ correct: false, misconception: null, step: 3 }))(
      context({ consecutiveStuck: 1, procedureStepsRight: 2 }),
      ANSWER,
    );

    expect(decision.defaultPlan).toMatchObject({
      kind: 'HINT',
      approach: 'point-to-step',
      evidence: { procedureStep: 4, stepReached: 3, stepCorrect: false, stuckOnItem: 2 },
    });
  });

  it('never offers REVEAL before every step has had a turn, with right steps in the stream', () => {
    let checked = 0;
    for (let seed = 1; seed <= 1_000; seed += 1) {
      let value = seed;
      const next = (): number => {
        value = (value * 1_103_515_245 + 12_345) % 2_147_483_648;
        return value / 2_147_483_648;
      };
      const steps = 2 + Math.floor(next() * 5);
      let stuck = 0;
      let right = 0;
      for (let turn = 0; turn < 12 && stuck + right < steps; turn += 1) {
        const roll = next();
        const step = stuck + right > 0 ? stuck + right : undefined;
        const rightStep = step !== undefined && roll < 0.4;
        const incoming =
          roll < 0.8
            ? ANSWER
            : roll < 0.9
              ? event({ kind: 'CONFUSED', aboutMoveId: 'ask-1' })
              : event({
                  kind: 'SKIP',
                  respondsTo: 'ask-1',
                  reason: SKIP_REASONS[Math.floor(next() * SKIP_REASONS.length)],
                });
        const decision = policy(() => ({
          correct: rightStep,
          misconception: null,
          ...(step === undefined ? {} : { step }),
        }))(
          context({
            procedureSteps: steps,
            consecutiveStuck: stuck,
            procedureStepsRight: right,
            consecutiveWrong: stuck,
            wrongOnSkill: stuck,
          }),
          incoming,
        );
        const label = `seed ${String(seed)}, turn ${String(turn)}`;
        expect(decision.defaultPlan.kind, label).not.toBe('REVEAL');
        expect(decision.allowedMoves, label).not.toContain('REVEAL');
        expect(decision.allowedMoves, label).not.toContain('PRAISE');
        checked += 1;
        if (incoming.kind === 'SKIP') break;
        if (incoming.kind === 'ANSWER' && rightStep) right += 1;
        else stuck += 1;
      }
    }
    expect(checked).toBeGreaterThan(2_000);
  });
});
