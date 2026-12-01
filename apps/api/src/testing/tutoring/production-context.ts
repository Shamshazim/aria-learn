import { bandForGrade } from '@aria/shared';
import { stepBack, type CommittedTurn, type LoadedTurnContext, type MovePlan } from '@aria/tutor';

import { createInventoryService, type LessonNote } from '@/curriculum';
import { scrubLearnerContext } from '@/privacy';
import { procedureSteps, type ArithmeticProblem } from '@/quality/arithmetic';
import type { ApiModelContext } from '@/services/content/turn-content.service';
import type { ProcedureStepTarget } from '@/services/content/turn-content.types';
import { schedulerGraph } from '@/services/scheduler/scheduler-graph';
import type { TutoringScenario } from '@/testing/tutoring/scenario';

/**
 * The context the production policy runs on in a golden replay. Split from the adapter because
 * the replay keeps its own counters in place of a session log: the wrong answers on the item,
 * the last approach and (P3-08-F1) the steps answered right and the step asked now.
 */

/** The skill the recorded golden scenarios are written against. */
export const GOLDEN_SKILL = 'ADD.FACT.10';

export type GoldenProgress = Readonly<{
  wrong: number;
  lastApproach: string | null;
  stepsRight: number;
  step: ProcedureStepTarget | null;
}>;

export const START: GoldenProgress = { wrong: 0, lastApproach: null, stepsRight: 0, step: null };

/** What one committed turn does to the counters a session log would otherwise give. */
export function advance(
  progress: GoldenProgress,
  turn: CommittedTurn,
  problem: ArithmeticProblem | null,
): GoldenProgress {
  const graded = turn.decision.graded;
  const rightStep = graded?.step !== undefined && graded.correct;
  const wrong = rightStep
    ? progress.wrong
    : graded?.correct === false
      ? progress.wrong + 1
      : graded?.correct === true
        ? 0
        : progress.wrong;
  return {
    wrong,
    lastApproach: turn.plan.approach,
    stepsRight:
      graded?.correct === true && !rightStep ? 0 : progress.stepsRight + (rightStep ? 1 : 0),
    step: askedStep(turn.plan, problem),
  };
}

/** P3-08-F1: what the record says about the step, for the transcript. */
export function stepRecord(
  turn: CommittedTurn,
): Readonly<{ stepReached?: number; stuckOnItem?: number }> {
  const step = turn.decision.graded?.step;
  const stuck = turn.plan.evidence?.stuckOnItem;
  return {
    ...(step === undefined ? {} : { stepReached: step }),
    ...(typeof stuck === 'number' ? { stuckOnItem: stuck } : {}),
  };
}

function askedStep(plan: MovePlan, problem: ArithmeticProblem | null): ProcedureStepTarget | null {
  const index = plan.evidence?.procedureStep;
  if (plan.approach !== 'point-to-step' || typeof index !== 'number' || problem === null) {
    return null;
  }
  const step = procedureSteps(problem)[index - 1];
  return step === undefined ? null : { index, answer: step.answer };
}

/**
 * P2H-10: the golden scenarios run on the real note for the skill they name, so a rubric
 * round is scoring the grounding the production path actually gets — and (P3-04) on the real
 * graph, so a child with no history has the real step underneath.
 */
export function goldenCurriculum(
  skill: string,
): Readonly<{ lesson: LessonNote | null; prerequisite: string | null }> {
  const inventory = createInventoryService();
  return {
    lesson: inventory.getLesson(skill),
    prerequisite: stepBack(skill, new Map(), schedulerGraph(inventory.listSkills())),
  };
}

/** P3-07: a scenario may name its own item; the rest run on the default golden skill. */
export function skillOf(scenario: TutoringScenario): string {
  return scenario.context.item?.skillCode ?? GOLDEN_SKILL;
}

/** A hint at step 3 is different teaching from a hint at step 2, and the record says so. */
export function approachIdOf(plan: MovePlan): string {
  const step = plan.evidence?.procedureStep;
  return typeof step === 'number' ? `${plan.approach}:${String(step)}` : plan.approach;
}

export function productionContext(
  input: Readonly<{
    scenario: TutoringScenario;
    event: TutoringScenario['steps'][number]['event'];
    sessionId: string;
    progress: GoldenProgress;
    outcomes: ReadonlyMap<string, 'correct' | 'wrong' | 'step-correct'>;
    lesson: LessonNote | null;
    prerequisite: string | null;
  }>,
): LoadedTurnContext<ApiModelContext> {
  const { scenario, event, sessionId, outcomes } = input;
  const { wrong, lastApproach } = input.progress;
  const problem = scenario.context.item?.arithmeticProblem ?? null;
  const answer = event.kind === 'ANSWER' ? (event.text ?? event.choiceId ?? '') : '';
  const answerKey = outcomes.get(event.id) === 'correct' ? answer : '__recorded-correct-answer__';
  return {
    session: {
      id: sessionId,
      studentId: 'golden-student',
      subject: 'golden',
      grade: scenario.grade,
      band: bandForGrade(scenario.grade),
      skillCode: skillOf(scenario),
      startedAt: new Date('2026-08-24T19:55:00.000Z'),
      attempts: wrong,
      consecutiveWrong: wrong,
      consecutiveSilences: 0,
      // Every graded scenario answers one item, so each wrong answer is a stuck turn on it.
      // Holding this at zero made every miss look like the first, and the reteach never came.
      consecutiveStuck: wrong,
      wrongOnSkill: wrong,
      correctStreak: 0,
      nextTopic: null,
      repeatedMisconception: null,
      lastApproach,
      unmetPrerequisite: input.prerequisite,
      procedureSteps: problem === null ? 0 : procedureSteps(problem).length,
      procedureStepsRight: input.progress.stepsRight,
    },
    modelContext: {
      scrubbed: scrubLearnerContext({ identifiers: {} }, { pseudonym: 'omit' }),
      answerKey,
      latestQuestion: 'Recorded golden question.',
      estimatedTokens: 0,
      retrievedFactIds: [],
      recentContentItemIds: [],
      recentIntents: [],
      arithmeticProblem: problem,
      procedureStep: input.progress.step,
      lesson: input.lesson,
      completionOnly: false,
      latestAsk: null,
    } satisfies ApiModelContext,
    recentKinds: [],
  };
}
