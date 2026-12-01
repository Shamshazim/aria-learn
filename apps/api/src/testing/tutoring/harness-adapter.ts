import { bandForGrade, sessionIdSchema } from '@aria/shared';
import {
  createTutorHarness,
  type CommittedTurn,
  type MovePlan,
  type TutorPorts,
} from '@aria/tutor';

import { createIntentClassifier } from '@/ai/intent/model-intent.classifier';
import { fixedClock } from '@/lib/clock';
import { createTutorService } from '@/services/tutor/tutor.service';
import {
  advance,
  approachIdOf,
  goldenCurriculum,
  productionContext,
  skillOf,
  START,
  stepRecord,
  type GoldenProgress,
} from '@/testing/tutoring/production-context';
import type { TutorImplementation } from '@/testing/tutoring/replay';
import type { TutoringScenario } from '@/testing/tutoring/scenario';

export function createHarnessTutor(scenario: TutoringScenario): TutorImplementation {
  if (scenario.context.answerOutcomes.length > 0) return createProductionPolicyTutor(scenario);
  const steps = new Map(scenario.steps.map((step) => [step.event.id, step]));
  let committed: CommittedTurn | null = null;
  let tick = 0;
  const harness = createTutorHarness(
    ports(
      scenario,
      steps,
      (turn) => {
        committed = turn;
      },
      () => ++tick,
    ),
  );
  return {
    handle: async (event, control) => {
      const step = requireStep(steps, event.id);
      for (const moveId of step.scripted.stopMoveIds) control.stopMove(moveId);
      const moves = await harness.handle(event);
      return {
        moves,
        evidence: {
          ...step.scripted.evidence,
          ...(committed?.plan.approach === undefined
            ? {}
            : { approachId: committed.plan.approach }),
        },
      };
    },
  };
}

/** The stale-`SILENCE` check compares against the last move Aria delivered (P2H-01). */
function latestMoveId(committed: CommittedTurn | null): string | null {
  return committed?.moves.at(-1)?.id ?? null;
}

function createProductionPolicyTutor(scenario: TutoringScenario): TutorImplementation {
  const steps = new Map(scenario.steps.map((step) => [step.event.id, step]));
  const outcomes = new Map(
    scenario.context.answerOutcomes.map((item) => [item.eventId, item.outcome]),
  );
  let committed: CommittedTurn | null = null;
  let progress: GoldenProgress = START;
  const sessionId = sessionIdSchema.parse('00000000-0000-4000-8000-000000000901');
  const fixed = { scenario, sessionId, outcomes, ...goldenCurriculum(skillOf(scenario)) };
  const service = createTutorService({
    ports: {
      loadContext: (event) => Promise.resolve(productionContext({ ...fixed, event, progress })),
      resolveContent: ({ event }) => {
        const scripted = requireStep(steps, event.id).scripted;
        return Promise.resolve({ moves: scripted.moves, privateEvidence: scripted.evidence });
      },
      commit: (turn) => {
        committed = turn;
        progress = advance(progress, turn, scenario.context.item?.arithmeticProblem ?? null);
        return Promise.resolve();
      },
    },
    clock: fixedClock(new Date('2026-08-24T20:00:00.000Z')),
    sessionLimitMs: () => 20 * 60_000,
    requireOwnership: () => Promise.resolve(),
    latestMoveId: () => Promise.resolve(latestMoveId(committed)),
    resyncAnswer: () => Promise.resolve(null),
    logger: { info: () => undefined },
    // Golden replay is deterministic: the rules decide, never a model. The planner is present
    // and always declines, so the recorded policy plan is what runs (P2H-06).
    intent: createIntentClassifier({ ai: null }),
    planner: ({ fallback }) => Promise.resolve(fallback),
  });
  return {
    handle: async (event, control) => {
      const step = requireStep(steps, event.id);
      for (const moveId of step.scripted.stopMoveIds) control.stopMove(moveId);
      const moves = await service.handle('golden-student', { ...event, sessionId });
      return {
        moves,
        evidence: {
          ...step.scripted.evidence,
          ...(committed === null
            ? {}
            : {
                approachId: approachIdOf(committed.plan),
                plannedMove: committed.plan.kind,
                ...stepRecord(committed),
              }),
        },
      };
    },
  };
}

function ports(
  scenario: TutoringScenario,
  steps: ReadonlyMap<string, TutoringScenario['steps'][number]>,
  onCommit: (turn: CommittedTurn) => void,
  nowMs: () => number,
): TutorPorts<null> {
  return {
    loadContext: (event) =>
      Promise.resolve({
        session: {
          id: event.sessionId ?? `golden-${scenario.id}`,
          studentId: 'golden-student',
          subject: 'golden',
          grade: scenario.grade,
          band: bandForGrade(scenario.grade),
          skillCode: null,
          startedAt: new Date('2026-08-24T20:00:00.000Z'),
          attempts: 0,
          consecutiveWrong: 0,
          consecutiveSilences: 0,
          consecutiveStuck: 0,
          correctStreak: 0,
          nextTopic: null,
          repeatedMisconception: null,
          lastApproach: null,
          unmetPrerequisite: null,
        },
        modelContext: null,
        recentKinds: [],
      }),
    applyPolicy: (_context, event) => {
      const step = requireStep(steps, event.id);
      const fallback = plan(step, event.id);
      const outcome = scenario.context.answerOutcomes.find((item) => item.eventId === event.id);
      return Promise.resolve({
        allowedMoves: [fallback.kind],
        // Golden replay is a recording, not a judgement: the scripted move is the only move.
        decisive: true,
        reasons: ['golden_recorded_response'],
        defaultPlan: fallback,
        graded:
          outcome === undefined
            ? null
            : { correct: outcome.outcome === 'correct', misconception: null },
        terminal: event.kind === 'LEAVE' || event.kind === 'PAUSE',
      });
    },
    planMove: ({ fallback }) => Promise.resolve(fallback),
    resolveContent: ({ event }) => {
      const scripted = requireStep(steps, event.id).scripted;
      return Promise.resolve({ moves: scripted.moves, privateEvidence: scripted.evidence });
    },
    commit: (turn) => {
      onCommit(turn);
      return Promise.resolve();
    },
    emit: (moves) => Promise.resolve(moves),
    nowMs,
  };
}

function plan(step: TutoringScenario['steps'][number], eventId: string): MovePlan {
  const first = step.scripted.moves[0];
  return {
    kind: first?.kind ?? 'SAY',
    approach: step.scripted.evidence.approachId ?? `policy-${eventId}`,
    reason: 'Golden recorded-response plan.',
    skillCode: null,
    attempt: 1,
  };
}

function requireStep(
  steps: ReadonlyMap<string, TutoringScenario['steps'][number]>,
  eventId: string,
): TutoringScenario['steps'][number] {
  const step = steps.get(eventId);
  if (step === undefined) throw new Error(`No golden step for ${eventId}`);
  return step;
}
