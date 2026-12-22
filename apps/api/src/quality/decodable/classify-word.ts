import { decompose, type Unit } from './decompose';
import {
  CONSONANT_LE,
  codaBlendPattern,
  graphemePatterns,
  onsetBlendPattern,
  shortVowelPattern,
  silentEPattern,
} from './patterns-by-grapheme';

/**
 * P4-02: every pattern a word needs, or `null` when it cannot be read with the P4-01 ladder.
 *
 * A word is tried as one syllable, then as a base and an ending ("jumped" is jump + -ed), then
 * as two syllables. The order matters: "jumped" would otherwise look like two closed syllables.
 * Everything a word uses is required, not just its highest rung: "shake" needs silent e *and*
 * sh, and a child taught one but not the other cannot read it.
 */
export type Requirement = readonly string[];

/** Spellings a rung's rule would misread: "all", "kind", "old", "was", "work". */
const IRREGULAR = [
  /(all|alk|alt|ald|ild|ind|old|olt)$/,
  // "was", "want", "wash", "swan": a after w is not a short a. A silent-e word ("wave",
  // "wake", "quake") follows its rule like any other, so the e shape is left alone.
  /^(wa|swa|qua)(?![b-df-hj-np-tv-z]e$)/,
  /^(wor|war)/,
];
/** A soft c ("cent", "face") follows no taught pattern. */
const SOFT_C = /c[eiy]/;

/** `vowel`: an ending that starts with a vowel, which doubles or drops what comes before it. */
const ENDINGS: readonly Readonly<{
  suffix: string;
  code: string;
  vowel: boolean;
  base?: RegExp;
}>[] = [
  { suffix: 'ing', code: 'END_ING', vowel: true },
  { suffix: 'ed', code: 'END_ED', vowel: true },
  { suffix: 'est', code: 'END_ER_EST', vowel: true },
  { suffix: 'er', code: 'END_ER_EST', vowel: true },
  { suffix: 'es', code: 'END_S_ES', vowel: false, base: /(s|x|z|sh|ch)$/ },
  { suffix: 's', code: 'END_S_ES', vowel: false, base: /[^s]$/ },
];

export function requiredPatterns(word: string): Requirement | null {
  const units = unitsOf(word);
  if (units === null) return null;
  return oneSyllable(units) ?? withEnding(word) ?? twoSyllables(units);
}

/** A stem after its ending is taken off: one syllable or two, but no second ending. */
function baseWord(word: string): Requirement | null {
  const units = unitsOf(word);
  return units === null ? null : (oneSyllable(units) ?? twoSyllables(units));
}

function unitsOf(word: string): readonly Unit[] | null {
  if (IRREGULAR.some((rule) => rule.test(word)) || SOFT_C.test(word)) return null;
  return decompose(word);
}

function withEnding(word: string): Requirement | null {
  for (const ending of ENDINGS) {
    if (!word.endsWith(ending.suffix) || word.length <= ending.suffix.length + 1) continue;
    const stem = word.slice(0, -ending.suffix.length);
    if (ending.base !== undefined && !ending.base.test(stem)) continue;
    const found = baseWord(ending.vowel ? restored(stem) : stem);
    if (found !== null) return [...found, ending.code];
  }
  return null;
}

/** One short vowel and one consonant at the end of a stem ("hop", "bak"); never x, w or y. */
const SHORT_FINAL = /(^|[^aeiou])[aeiou][b-df-hj-np-tvz]$/;

/**
 * The word an ending was added to. Before a vowel ending a short vowel doubles its consonant
 * ("hopped" is hop) and a silent e drops ("hoped" is hope), so a doubled letter is undone and
 * a single one after a short vowel means the e was there: "baked" is bake, never "bak".
 */
function restored(stem: string): string {
  const last = stem.charAt(stem.length - 1);
  if (stem.length > 2 && stem.charAt(stem.length - 2) === last) return stem.slice(0, -1);
  return SHORT_FINAL.test(stem) ? `${stem}e` : stem;
}

const NUCLEUS: ReadonlySet<Unit['kind']> = new Set(['vowel', 'team', 'r-vowel', 'y']);

function endsInSilentE(units: readonly Unit[]): boolean {
  const [vowel, consonant, e] = units.slice(-3);
  return (
    units.length >= 3 &&
    vowel?.kind === 'vowel' &&
    consonant?.kind === 'consonant' &&
    e?.kind === 'vowel' &&
    e.text === 'e'
  );
}

/** One vowel sound with what comes before and after it, as P4-01's rungs 1–5 teach. */
function oneSyllable(units: readonly Unit[]): Requirement | null {
  const silentE = endsInSilentE(units);
  const body = silentE ? units.slice(0, -1) : units;
  const nuclei = body.flatMap((unit, index) => (NUCLEUS.has(unit.kind) ? [index] : []));
  const [at] = nuclei;
  if (nuclei.length !== 1 || at === undefined) return null;
  const vowel = nucleusPatterns(body, at, silentE);
  const onset = edgePatterns(body.slice(0, at), onsetBlendPattern);
  const coda = edgePatterns(body.slice(at + 1), codaBlendPattern);
  if (vowel === null || onset === null || coda === null) return null;
  return [...onset, ...vowel, ...coda];
}

function nucleusPatterns(body: readonly Unit[], at: number, silentE: boolean): Requirement | null {
  const unit = body[at];
  if (unit === undefined || unit.kind === 'y') return null;
  if (unit.kind !== 'vowel') return graphemePatterns(unit.text);
  if (silentE) return listOf(silentEPattern(unit.text));
  // A single vowel with nothing after it is an open syllable ("go", "me"): no rung teaches it.
  if (at === body.length - 1) return null;
  return listOf(shortVowelPattern(unit.text));
}

/** The consonants before or after the vowel: one letter, one digraph, or a taught blend. */
function edgePatterns(
  edge: readonly Unit[],
  blend: (cluster: string) => string | null,
): Requirement | null {
  if (edge.length === 0) return [];
  const [only] = edge;
  if (edge.length === 1 && only !== undefined) {
    return only.kind === 'consonant' ? [] : graphemePatterns(only.text);
  }
  if (edge.some((unit) => unit.kind !== 'consonant')) return null;
  return listOf(blend(edge.map((unit) => unit.text).join('')));
}

/** Two syllables, in the three shapes rung 6 teaches: rab|bit, cup|cake, can|dle. */
function twoSyllables(units: readonly Unit[]): Requirement | null {
  return consonantLe(units) ?? splitBetweenConsonants(units);
}

function consonantLe(units: readonly Unit[]): Requirement | null {
  const [consonant, l, e] = units.slice(-3);
  if (units.length < 4 || consonant === undefined || l?.text !== 'l' || e?.text !== 'e')
    return null;
  if (!CONSONANT_LE.has(consonant.text)) return null;
  const first = oneSyllable(units.slice(0, -3));
  return first === null ? null : ['MULTI_CONSONANT_LE', ...first];
}

/** Two short or silent-e syllables split between two consonants (VC|CV). */
function splitBetweenConsonants(units: readonly Unit[]): Requirement | null {
  const at = units.findIndex((unit) => NUCLEUS.has(unit.kind));
  if (at < 0 || units[at]?.kind !== 'vowel' || !consonantPairAfter(units, at)) return null;
  const second = units.slice(at + 2);
  // Plain letters only: a team or digraph in the second syllable is not a rung-6 shape.
  if (!second.every((unit) => unit.kind === 'vowel' || unit.kind === 'consonant')) return null;
  const head = oneSyllable(units.slice(0, at + 2));
  const tail = oneSyllable(second);
  if (head === null || tail === null) return null;
  return [endsInSilentE(second) ? 'MULTI_SILENT_E' : 'MULTI_CLOSED', ...head, ...tail];
}

function consonantPairAfter(units: readonly Unit[], at: number): boolean {
  const [left, right] = units.slice(at + 1, at + 3);
  return left?.kind === 'consonant' && right?.kind === 'consonant';
}

function listOf(code: string | null): Requirement | null {
  return code === null ? null : [code];
}
