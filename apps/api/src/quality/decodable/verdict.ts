/**
 * P4-02: whether a passage can be read with what this child has been taught, and if not, what
 * stopped it. A word that fails is reported once, with every place it appears, so a passage
 * that says "ship" five times names one problem, not five.
 */
export const UNSEGMENTABLE = 'UNSEGMENTABLE';

export type DecodableOffence = Readonly<{
  word: string;
  /** The highest-rung pattern the word needs and the child has not been taught, or
   *  `UNSEGMENTABLE` when no taught pattern can spell it at all ("yacht", "can't", "3"). */
  requiredPattern: string;
  /** Word positions in the passage, from 0, in order. */
  positions: readonly number[];
}>;

export type DecodableVerdict =
  Readonly<{ ok: true }> | Readonly<{ ok: false; offending: readonly DecodableOffence[] }>;
