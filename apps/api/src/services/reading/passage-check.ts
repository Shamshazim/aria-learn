import type { Band } from '@aria/shared';

import type { QualityGate } from '@/quality';
import { checkDecodable } from '@/quality/decodable';
import { requiredPatterns } from '@/quality/decodable/classify-word';
import { tokenize } from '@/quality/decodable/normalize';
import type { TaughtPatterns } from '@/types/reading';

import { LENGTH_BUCKETS } from './passage-key';

/**
 * P4-03: whether a passage may be read by this child. The gate runs on every passage that is
 * returned — cached, banked or generated — with the child's taught set, so the decodable check
 * (P4-02) has a passing verdict for each one; a generation must also feature the target at
 * least three times and fit the band's length.
 */
export type PassageVerdict = Readonly<{ ok: boolean; offendingWords: readonly string[] }>;

export function gatePassage(
  gate: QualityGate,
  input: Readonly<{ text: string; taught: TaughtPatterns; band: Band; reviewed: boolean }>,
): boolean {
  return (
    gate({
      id: 'passage',
      kind: 'decodable',
      taught: input.taught,
      band: input.band,
      childText: input.text,
      factual: false,
      grounding: input.reviewed ? 'reviewed-bank' : 'unsupported',
      purpose: 'read_aloud',
    }).verdict === 'pass'
  );
}

export function checkGenerated(
  gate: QualityGate,
  input: Readonly<{ text: string; taught: TaughtPatterns; band: Band; target: string }>,
): PassageVerdict {
  const decodable = checkDecodable({ text: input.text, taught: input.taught });
  const offendingWords = decodable.ok ? [] : decodable.offending.map((offence) => offence.word);
  const words = tokenize(input.text).length;
  const bucket = LENGTH_BUCKETS[input.band];
  const ok =
    offendingWords.length === 0 &&
    words >= bucket.min &&
    words <= bucket.max &&
    featured(input.text, input.target, input.taught) >= 3 &&
    gatePassage(gate, { ...input, reviewed: false });
  return { ok, offendingWords };
}

/** How many words need the target pattern; a sight word does not count as practice. */
export function featured(text: string, target: string, taught: TaughtPatterns): number {
  const sight = new Set(taught.sightWords);
  return tokenize(text).filter(
    ({ word }) => !sight.has(word) && (requiredPatterns(word) ?? []).includes(target),
  ).length;
}

/** Every pattern a passage's words need, sight words aside — recorded with a stored passage. */
export function patternsOf(text: string, taught: TaughtPatterns): readonly string[] {
  const sight = new Set(taught.sightWords);
  const codes = new Set<string>();
  for (const { word } of tokenize(text)) {
    if (sight.has(word)) continue;
    for (const code of requiredPatterns(word) ?? []) codes.add(code);
  }
  return [...codes].sort();
}
