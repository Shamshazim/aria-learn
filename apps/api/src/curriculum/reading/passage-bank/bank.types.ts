/**
 * P4-03: one reviewed passage. `patterns` is every phonics pattern its words need, recorded
 * so a reviewer can see what a child must have been taught to read it; a test recomputes it
 * with the P4-02 filter and fails if the two disagree. `target` appears at least three times.
 */
export type BankPassage = Readonly<{
  id: string;
  target: string;
  patterns: readonly string[];
  text: string;
}>;
