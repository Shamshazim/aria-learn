import { procedureSteps, type ArithmeticProblem } from '@/quality/arithmetic';
import type { ProcedureStepTarget } from '@/services/content/turn-content.types';
import type { AskRecord } from '@/services/tutor/answer-target';

/** P3-07: how many steps the item's written method has; zero for an item with no method. */
export function stepCount(problem: ArithmeticProblem | null): number {
  return problem === null ? 0 : procedureSteps(problem).length;
}

/**
 * P3-08-F1: the step this asking pointed at. Read from the asking itself, not the merged
 * evidence of every asking: after a reteach the item is asked whole again, and an answer to it
 * is about the whole item, not the step the hint before the reteach named.
 */
export function askedStep(
  ask: AskRecord | null,
  problem: ArithmeticProblem | null,
): ProcedureStepTarget | null {
  const index = ask?.evidence.procedureStep;
  if (ask?.evidence.approach !== 'point-to-step' || typeof index !== 'number' || problem === null) {
    return null;
  }
  const step = procedureSteps(problem)[index - 1];
  return step === undefined ? null : { index, answer: step.answer };
}

/**
 * P3-08-F1: whether an answer is this step's answer. Steps are small whole numbers ("3",
 * "12"), so spacing, case and a leading zero do not make a right step wrong.
 */
export function isStepAnswer(answer: string, step: ProcedureStepTarget): boolean {
  const compact = (value: string): string =>
    value.trim().toLocaleLowerCase().replaceAll(/\s+/g, '');
  const [given, expected] = [compact(answer), compact(step.answer)];
  if (given === '') return false;
  if (given === expected) return true;
  const [left, right] = [Number(given), Number(expected)];
  return Number.isFinite(left) && Number.isFinite(right) && left === right;
}
