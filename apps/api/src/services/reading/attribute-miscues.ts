import type { AlignedWord } from '@aria/voice';

import { requiredPatterns } from '@/quality/decodable/classify-word';
import { tokenize } from '@/quality/decodable/normalize';

/**
 * P4-04: which phonics patterns a reading exercised, and which the misses share. A missed word
 * (substituted or skipped) counts against every pattern it needs, found by the P4-02 classifier
 * on the word as printed; a sight word exercises no pattern. Two misses on silent-e words are
 * one problem with silent e — one hint, not two.
 */
export type PatternTally = Readonly<{ code: string; seen: number; missed: number }>;

export type MiscueAttribution = Readonly<{
  /** Every pattern the passage's words needed, with how often it came up and was missed. */
  patterns: readonly PatternTally[];
  /** Missed words no taught pattern accounts for: the passage should not have reached this child. */
  untaughtMisses: readonly Readonly<{ word: string; pattern: string }>[];
}>;

export function attributeMiscues(
  input: Readonly<{
    passage: string;
    aligned: readonly AlignedWord[];
    sightWords: readonly string[];
    taught: ReadonlySet<string>;
  }>,
): MiscueAttribution {
  const sight = new Set(input.sightWords);
  const seen = tally(
    tokenize(input.passage).map(({ word }) => word),
    sight,
  );
  const missedWords = input.aligned.flatMap((word) =>
    word.reference !== null && (word.result === 'substitution' || word.result === 'omission')
      ? [word.reference]
      : [],
  );
  const missed = tally(missedWords, sight);
  const untaughtMisses = missedWords
    .filter((word) => !sight.has(word))
    .flatMap((word) =>
      (requiredPatterns(word) ?? [])
        .filter((code) => !input.taught.has(code))
        .map((pattern) => ({ word, pattern })),
    );
  const patterns = [...seen].map(([code, count]) => ({
    code,
    seen: count,
    missed: missed.get(code) ?? 0,
  }));
  return { patterns, untaughtMisses };
}

/** How many of `words` need each pattern; a sight word exercises none. */
function tally(words: readonly string[], sight: ReadonlySet<string>): Map<string, number> {
  const counts = new Map<string, number>();
  for (const word of words) {
    if (sight.has(word)) continue;
    for (const code of requiredPatterns(word) ?? []) counts.set(code, (counts.get(code) ?? 0) + 1);
  }
  return counts;
}

/** The one pattern behind two or more misses, most-missed first; null when none repeats. */
export function sharedMissPattern(attribution: MiscueAttribution): string | null {
  const repeated = attribution.patterns
    .filter((tally) => tally.missed >= 2)
    .sort((left, right) => right.missed - left.missed);
  return repeated[0]?.code ?? null;
}
