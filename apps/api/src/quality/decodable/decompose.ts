/**
 * P4-02: a word as the grapheme units a child reads, longest match first ("ship" is sh-i-p,
 * never s-h-i-p; "night" is n-igh-t).
 *
 * The units are the graphemes the P4-01 ladder teaches, plus single consonants, which every
 * pattern assumes (letter sounds come before the first rung). `null` means the word cannot be
 * segmented into those units at all: a digit, an apostrophe, a letter outside a–z.
 */
export type UnitKind = 'consonant' | 'digraph' | 'double' | 'vowel' | 'team' | 'r-vowel' | 'y';
export type Unit = Readonly<{ text: string; kind: UnitKind }>;

const TEAMS = [
  'igh',
  'ai',
  'ay',
  'ee',
  'ea',
  'oa',
  'ow',
  'oo',
  'ou',
  'oi',
  'oy',
  'au',
  'aw',
  'ew',
  'ue',
];
const R_VOWELS = ['ar', 'or', 'er', 'ir', 'ur'];
const DIGRAPHS = ['sh', 'ch', 'th', 'wh', 'ck', 'ng'];
const DOUBLES = ['ff', 'll', 'ss', 'zz'];

/** Longest first, so a three-letter unit is tried before the two-letter units inside it. */
const MULTI_LETTER: readonly Unit[] = [
  ...TEAMS.map((text) => ({ text, kind: 'team' as const })),
  ...R_VOWELS.map((text) => ({ text, kind: 'r-vowel' as const })),
  ...DIGRAPHS.map((text) => ({ text, kind: 'digraph' as const })),
  ...DOUBLES.map((text) => ({ text, kind: 'double' as const })),
  // "qu" is read as one consonant sound and taught with the letters, not as a pattern.
  { text: 'qu', kind: 'consonant' as const },
].sort((left, right) => right.text.length - left.text.length);

const VOWELS = new Set(['a', 'e', 'i', 'o', 'u']);
const CONSONANTS = new Set('bcdfghjklmnprstvwxz'.split(''));

export function decompose(word: string): readonly Unit[] | null {
  const units: Unit[] = [];
  let index = 0;
  while (index < word.length) {
    const unit = unitAt(word, index);
    if (unit === null) return null;
    units.push(unit);
    index += unit.text.length;
  }
  return units;
}

function unitAt(word: string, index: number): Unit | null {
  for (const unit of MULTI_LETTER) {
    if (word.startsWith(unit.text, index)) return unit;
  }
  const letter = word.charAt(index);
  if (VOWELS.has(letter)) return { text: letter, kind: 'vowel' };
  if (CONSONANTS.has(letter)) return { text: letter, kind: 'consonant' };
  // "y" is a consonant before a vowel ("yes") and a vowel sound otherwise ("my", "happy"),
  // which no rung teaches; the classifier refuses the second.
  if (letter === 'y') {
    return VOWELS.has(word.charAt(index + 1))
      ? { text: 'y', kind: 'consonant' }
      : { text: 'y', kind: 'y' };
  }
  return null;
}
