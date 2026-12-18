import type { TaughtPatterns } from '@/types/reading';

import { requiredPatterns } from './classify-word';
import { tokenize } from './normalize';
import { rungOf } from './patterns-by-grapheme';
import { UNSEGMENTABLE, type DecodableOffence, type DecodableVerdict } from './verdict';

export { UNSEGMENTABLE, type DecodableOffence, type DecodableVerdict } from './verdict';

/**
 * P4-02: the decodable-text filter. `master-plan.md` §6.1: "A model will break this rule
 * constantly unless we enforce it in code. So we do." The bar (§11) is 100%: no passage
 * reaches a child with a word outside their taught patterns.
 *
 * Pure: no I/O, no model, no clock. A word passes when it is one of the child's sight words,
 * or when every pattern it needs has been taught. Names get no exemption — "Sam" is decoded
 * like any other word and passes; "Rocky" needs "y" as a vowel, which no rung teaches.
 */
export function checkDecodable(
  input: Readonly<{ text: string; taught: TaughtPatterns }>,
): DecodableVerdict {
  const sightWords = new Set(input.taught.sightWords);
  const taught = new Set(input.taught.patterns.map((pattern) => pattern.code));
  const verdicts = new Map<string, string | null>();
  const offences = new Map<string, number[]>();

  for (const { word, position } of tokenize(input.text)) {
    let missing = verdicts.get(word);
    if (missing === undefined) {
      missing = sightWords.has(word) ? null : missingPattern(word, taught);
      verdicts.set(word, missing);
    }
    if (missing !== null) offences.set(word, [...(offences.get(word) ?? []), position]);
  }
  if (offences.size === 0) return { ok: true };
  const offending: DecodableOffence[] = [...offences].map(([word, positions]) => ({
    word,
    requiredPattern: verdicts.get(word) ?? UNSEGMENTABLE,
    positions,
  }));
  return { ok: false, offending };
}

/** `null` when the word can be read; otherwise the highest-rung pattern it is missing. */
function missingPattern(word: string, taught: ReadonlySet<string>): string | null {
  const required = requiredPatterns(word);
  if (required === null) return UNSEGMENTABLE;
  const missing = required.filter((code) => !taught.has(code));
  if (missing.length === 0) return null;
  return missing.reduce((highest, code) => (rungOf(code) > rungOf(highest) ? code : highest));
}
