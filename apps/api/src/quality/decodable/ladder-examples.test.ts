import { describe, expect, it } from 'vitest';

import { PHONICS_PATTERNS } from '@/curriculum/reading/phonics-patterns.data';
import type { PhonicsPattern, TaughtPatterns } from '@/types/reading';

import { checkDecodable } from '.';

/**
 * P4-01 authored every pattern's examples as "words a child can decode with this pattern and
 * the ones before it". That is exactly the filter's claim, so the ladder is its own fixture:
 * each example passes once its rung is taught, and fails the moment its own pattern is not.
 */
const stored = PHONICS_PATTERNS.map((pattern) => ({ ...pattern, id: pattern.code }));

function taughtThrough(rung: number, without?: string): TaughtPatterns {
  const patterns: PhonicsPattern[] = stored.filter(
    (pattern) => pattern.rung <= rung && pattern.code !== without,
  );
  return { patterns, sightWords: [], rung };
}

describe.each(stored)('the $code examples', (pattern) => {
  it.each(pattern.examples)('"%s" passes with its rung taught', (word) => {
    expect(checkDecodable({ text: word, taught: taughtThrough(pattern.rung) })).toEqual({
      ok: true,
    });
  });

  it.each(pattern.examples)('"%s" fails without its own pattern', (word) => {
    const verdict = checkDecodable({
      text: word,
      taught: taughtThrough(pattern.rung, pattern.code),
    });
    expect(verdict).toEqual({
      ok: false,
      offending: [{ word, requiredPattern: pattern.code, positions: [0] }],
    });
  });
});
