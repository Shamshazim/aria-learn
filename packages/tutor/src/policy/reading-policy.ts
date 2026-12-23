/**
 * P4-04: what Aria does after a child reads a passage aloud. Deterministic, like the rest of
 * the teaching policy (P1-08): the assessment counted what happened, and this only chooses.
 *
 * - Someone else read it (an uncertain speaker): a neutral thank-you. A child is never praised
 *   for reading they did not do.
 * - The recording cannot be trusted, or under half of it was right: no correction at all. A
 *   check-in ("Was that hard to hear?") and a shorter passage.
 * - Two or more misses share a pattern the child was never taught: the passage should not have
 *   reached them. Move on.
 * - Two or more misses share a taught pattern: one hint on that pattern, and that sentence again.
 * - Otherwise: specific praise for a word they read, then the next thing.
 */
export type ReadingDecisionInput = Readonly<{
  speaker: 'expected' | 'uncertain';
  confidence: 'low' | 'adequate';
  accuracy: number;
  /** The pattern two or more misses share, if any, and whether the child was taught it. */
  sharedMiss: Readonly<{ code: string; taught: boolean }> | null;
}>;

export type ReadingDecision =
  | Readonly<{ kind: 'thank'; reason: 'uncertain_speaker' }>
  | Readonly<{ kind: 'check_in'; reason: 'low_confidence' | 'not_reading_this_text' }>
  | Readonly<{ kind: 'switch'; reason: 'untaught_pattern'; pattern: string }>
  | Readonly<{ kind: 'hint'; reason: 'shared_miss'; pattern: string }>
  | Readonly<{ kind: 'praise'; reason: 'read_well' | 'kept_going' }>;

/** Below this, the child was not reading this text; above `READ_WELL`, they read it well. */
export const READING_FLOOR = 0.5;
export const READ_WELL = 0.95;

export function readingDecision(input: ReadingDecisionInput): ReadingDecision {
  if (input.speaker === 'uncertain') return { kind: 'thank', reason: 'uncertain_speaker' };
  if (input.confidence === 'low') return { kind: 'check_in', reason: 'low_confidence' };
  if (input.accuracy < READING_FLOOR) return { kind: 'check_in', reason: 'not_reading_this_text' };
  if (input.sharedMiss !== null && !input.sharedMiss.taught) {
    return { kind: 'switch', reason: 'untaught_pattern', pattern: input.sharedMiss.code };
  }
  if (input.sharedMiss !== null) {
    return { kind: 'hint', reason: 'shared_miss', pattern: input.sharedMiss.code };
  }
  return { kind: 'praise', reason: input.accuracy >= READ_WELL ? 'read_well' : 'kept_going' };
}
