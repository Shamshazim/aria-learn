import { PHONICS_PATTERNS } from '@/curriculum/reading/phonics-patterns.data';

/**
 * P4-02: the P4-01 ladder, indexed by what a word is made of. Derived from the pattern data
 * rather than written again, so the filter and the ladder cannot disagree about a grapheme.
 *
 * A grapheme two patterns share ("oo" in moon and book, "ow" in snow and cow) maps to both,
 * and a word using it needs both taught: the filter cannot tell which sound the word wants,
 * and the bar is no false pass (`master-plan.md` §11).
 */
const byGrapheme = new Map<string, string[]>();
const onsetBlends = new Map<string, string>();
const codaBlends = new Map<string, string>();

// Rung 6 describes word shapes (endings, syllable splits), not graphemes; its "er" is an
// ending, and indexing it would make the vowel in "her" need the -er ending too.
const SHAPES = /^(END_|MULTI_)/;

for (const pattern of PHONICS_PATTERNS.filter((item) => !SHAPES.test(item.code))) {
  for (const grapheme of pattern.graphemes) {
    if (pattern.code === 'BLEND_FINAL') codaBlends.set(grapheme, pattern.code);
    else if (pattern.code.startsWith('BLEND_')) onsetBlends.set(grapheme, pattern.code);
    else byGrapheme.set(grapheme, [...(byGrapheme.get(grapheme) ?? []), pattern.code]);
  }
}

/** Patterns a vowel team, r-controlled vowel, digraph or double letter needs; all of them. */
export function graphemePatterns(grapheme: string): readonly string[] | null {
  return byGrapheme.get(grapheme) ?? null;
}

/** A short vowel in a closed syllable ("a" in "cat"). */
export function shortVowelPattern(vowel: string): string | null {
  return graphemePatterns(vowel)?.find((code) => code.startsWith('CVC_SHORT_')) ?? null;
}

/** A vowel made long by a final silent e ("a" in "cake"), authored as "a_e". */
export function silentEPattern(vowel: string): string | null {
  return graphemePatterns(`${vowel}_e`)?.[0] ?? null;
}

export function onsetBlendPattern(cluster: string): string | null {
  return onsetBlends.get(cluster) ?? null;
}

export function codaBlendPattern(cluster: string): string | null {
  return codaBlends.get(cluster) ?? null;
}

/** The consonants that may come before a final "le" ("ble", "dle" … in MULTI_CONSONANT_LE). */
export const CONSONANT_LE: ReadonlySet<string> = new Set(
  PHONICS_PATTERNS.find((pattern) => pattern.code === 'MULTI_CONSONANT_LE')?.graphemes.map(
    (grapheme) => grapheme.charAt(0),
  ) ?? [],
);

const RUNGS = new Map(PHONICS_PATTERNS.map((pattern) => [pattern.code, pattern.rung]));

/** The rung a pattern sits on; 0 for a code the ladder does not have. */
export function rungOf(code: string): number {
  return RUNGS.get(code) ?? 0;
}
