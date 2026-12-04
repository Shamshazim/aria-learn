import { outcome, plan, type PolicyOutcome } from './outcome';

import type { LoadedTurnContext, PolicyDecision, SessionSnapshot } from '../types';

/**
 * P3-07: a `procedure` item is worked one step at a time, and its answer is never revealed
 * before the child has had a go at every step.
 *
 * Every turn on the item is a turn on the next step: one that went nowhere, because the hint
 * before it pointed there, and (P3-08-F1) one where the child got the step right. So with `n`
 * steps, the hints point at steps 1 to `n` in turn, and only the turn after the last of them
 * may show the answer. A fact or a number-sense item has no steps and is untouched.
 */
export function stepTurns(session: SessionSnapshot): number {
  return session.consecutiveStuck + (session.procedureStepsRight ?? 0);
}

export function stepsRemaining(session: SessionSnapshot): boolean {
  return stepTurns(session) < (session.procedureSteps ?? 0);
}

/** P3-08-F1: the decisive reason on a right step: the method is being walked, nothing to weigh. */
export const STEP_RIGHT_REASON = 'procedure_step_right';

/** A hint at the next step of the written method, never its answer and never the whole one. */
export function nextStepOutcome<TModelContext>(
  context: LoadedTurnContext<TModelContext>,
  reasons: readonly string[],
  options?: Parameters<typeof outcome>[2],
): PolicyOutcome {
  const step = stepTurns(context.session) + 1;
  return outcome(
    {
      ...plan(
        'HINT',
        'point-to-step',
        'A procedure is worked a step at a time; point at the next step.',
        context,
      ),
      evidence: stepEvidence(context, { procedureStep: step }, options?.graded ?? null),
    },
    [...reasons, 'procedure_next_step'],
    options,
  );
}

/**
 * P3-08-F1: the child got a step right. The item stays open: the next step is asked, or, after
 * the last one, the whole answer — "so what is 157 divided by 4?" — which is what closes it.
 */
export function stepRightOutcome<TModelContext>(
  context: LoadedTurnContext<TModelContext>,
  graded: NonNullable<PolicyDecision['graded']>,
): PolicyOutcome {
  const steps = context.session.procedureSteps ?? 0;
  if ((graded.step ?? steps) < steps) {
    return nextStepOutcome(context, [STEP_RIGHT_REASON], { graded });
  }
  return outcome(
    {
      ...plan(
        'HINT',
        'whole-answer',
        'Every step is done; ask the child to put them together.',
        context,
      ),
      evidence: stepEvidence(context, {}, graded),
    },
    [STEP_RIGHT_REASON, 'procedure_whole_answer'],
    { graded },
  );
}

/**
 * What the record keeps about the method on this turn: the step asked next, and — the two the
 * ticket asks for — the step this answer was about and the stuck count on the item after it.
 */
function stepEvidence<TModelContext>(
  context: LoadedTurnContext<TModelContext>,
  next: Readonly<{ procedureStep?: number }>,
  graded: PolicyDecision['graded'],
): Readonly<Record<string, number | boolean>> {
  const stuck = context.session.consecutiveStuck + (graded?.correct === true ? 0 : 1);
  return {
    ...next,
    procedureSteps: context.session.procedureSteps ?? 0,
    stuckOnItem: stuck,
    ...(graded?.step === undefined
      ? {}
      : { stepReached: graded.step, stepCorrect: graded.correct }),
  };
}

/**
 * A skip on a procedure with steps still to try: honoured, with a fresh question, but the
 * answer to this one is not shown. Showing it would be the whole method handed over at once.
 */
export function procedureSkipOutcome<TModelContext>(
  context: LoadedTurnContext<TModelContext>,
  reasons: readonly string[],
): PolicyOutcome {
  return outcome(
    plan(
      'ASK',
      'easier-item',
      'The child skipped a procedure mid-way; move on without showing its answer.',
      context,
    ),
    [...reasons, 'procedure_skip'],
  );
}
