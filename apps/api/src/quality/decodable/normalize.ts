/**
 * P4-02: a passage as the words a child will read, in order.
 *
 * Lower case, so "The" and "the" are one word. Curly quotes become a plain apostrophe first, so
 * "can’t" and "can't" are the same contraction. Hyphens and dashes split ("well-fed" is two
 * words to read). Punctuation around a word is dropped; an apostrophe inside one is kept, so a
 * contraction stays one unit. Digits are kept as they are: a numeral is not a decodable word,
 * and the decomposer refuses it rather than this file guessing how it is said.
 */
export type Token = Readonly<{ word: string; position: number }>;

const APOSTROPHES = /[‘’ʼ`´]/g;
const BREAKS = /[\s\-‐-―/]+/;
// At a word's edge an apostrophe is a quotation mark ('Sit,' she said), so it goes too.
const EDGE_PUNCTUATION = /^[^a-z0-9]+|[^a-z0-9]+$/g;

export function tokenize(text: string): readonly Token[] {
  const words = text
    .replace(APOSTROPHES, "'")
    .toLowerCase()
    .split(BREAKS)
    .map((raw) => raw.replace(EDGE_PUNCTUATION, ''))
    .filter((word) => word.length > 0);
  return words.map((word, position) => ({ word, position }));
}
