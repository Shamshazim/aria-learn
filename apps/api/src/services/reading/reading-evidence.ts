import type { Grade } from '@aria/shared';
import type { ReadingAssessment } from '@aria/voice';

import { implausibleAbove } from './norms.data';

/**
 * P4-04: whether a reading may move skill state. A low-confidence result must never do so —
 * the P2-10 exit bar. Durable needs all of: the assessment's own confidence and an expected
 * speaker (`mayCreateDurableEvidence`), at least eight words of the passage aligned, at least
 * half of them right (below that the child was not reading this text: a placement signal, not
 * a skill signal), and a WCPM the child's grade makes plausible.
 *
 * Every reading is stored either way; only a durable one is evidence.
 */
export const MIN_ALIGNED_WORDS = 8;
export const MIN_ACCURACY = 0.5;

export type ReadingEvidence = Readonly<{
  durable: boolean;
  accuracy: number;
  /** Words of the passage the alignment covered: omissions count, insertions do not. */
  referenceWords: number;
  reason: 'durable' | 'low_confidence' | 'too_short' | 'not_reading_this_text' | 'implausible_wcpm';
}>;

export function readingEvidence(
  assessment: ReadingAssessment,
  context: Readonly<{ grade: Grade; at: Date }>,
): ReadingEvidence {
  const reference = assessment.aligned.filter((word) => word.reference !== null);
  const correct = reference.filter((word) => word.result === 'correct').length;
  const accuracy = reference.length === 0 ? 0 : correct / reference.length;
  const base = { accuracy, referenceWords: reference.length };
  if (!assessment.mayCreateDurableEvidence)
    return { ...base, durable: false, reason: 'low_confidence' };
  if (reference.length < MIN_ALIGNED_WORDS) return { ...base, durable: false, reason: 'too_short' };
  if (accuracy < MIN_ACCURACY) return { ...base, durable: false, reason: 'not_reading_this_text' };
  if (assessment.wcpm > implausibleAbove(context.grade, context.at)) {
    return { ...base, durable: false, reason: 'implausible_wcpm' };
  }
  return { ...base, durable: true, reason: 'durable' };
}
