import { normalizeReadingWord, readingWords } from '@aria/voice';

/**
 * P4-08: where the child is in the passage, for a highlight their eyes can follow.
 *
 * Pure. The recogniser sends drafts of what it hears, each replacing the last, and a new
 * utterance starts from nothing once the child pauses. The position therefore remembers
 * where the current utterance began and matches each draft from there. Words are compared by
 * `@aria/voice`'s reading normalisation, the rule the assessment grades by, so "Cat," and
 * "cat" are one word here exactly as they are there.
 *
 * The highlight is a hint, not a judgement: a misread word is stepped past, never marked,
 * and the position never moves backwards past a word already confirmed.
 */
export type ReadingPosition = Readonly<{
  /** Index of the next word to read; the passage length when the child has reached the end. */
  next: number;
  /** Where the utterance being drafted began. */
  utteranceStart: number;
  /** The words of the last draft, to tell a revised draft from a new utterance. */
  heard: readonly string[];
}>;

export const READING_START: ReadingPosition = { next: 0, utteranceStart: 0, heard: [] };

/** How far ahead a heard word may land: a skipped word or two, not a jump down the page. */
const LOOKAHEAD = 3;

export function followReading(
  passage: readonly string[],
  position: ReadingPosition,
  draft: string,
): ReadingPosition {
  const heard = readingWords(draft);
  if (heard.length === 0) return position;
  const utteranceStart = isNewUtterance(position.heard, heard)
    ? position.next
    : position.utteranceStart;
  const reached = matchFrom(passage, utteranceStart, heard);
  return { next: Math.max(position.next, reached), utteranceStart, heard };
}

/** One piece of the passage as shown: a word with its place in the count, or the space after it. */
export type PassageToken = Readonly<{ text: string; word: number | null }>;

/**
 * The passage as the reader draws it. Every word keeps its own punctuation on screen, and
 * gets the index `followReading` counts it by; a lone dash or a space counts as no word.
 */
export function passageTokens(body: string): readonly PassageToken[] {
  let word = 0;
  return body
    .split(/(\s+)/u)
    .filter((text) => text !== '')
    .map((text) => {
      if (normalizeReadingWord(text) === '') return { text, word: null };
      word += 1;
      return { text, word: word - 1 };
    });
}

/** The passage's words the way `followReading` counts them. */
export function passageWords(body: string): readonly string[] {
  return readingWords(body);
}

/**
 * A draft that keeps less than half of the last one's opening words is a new utterance; a
 * draft that changed a word near its end ("sad" -> "sat on") is the same one, revised.
 */
function isNewUtterance(previous: readonly string[], heard: readonly string[]): boolean {
  if (previous.length === 0) return false;
  let shared = 0;
  while (shared < previous.length && previous[shared] === heard[shared]) shared += 1;
  return shared * 2 < previous.length;
}

function matchFrom(passage: readonly string[], start: number, heard: readonly string[]): number {
  let cursor = start;
  heard.forEach((word, index) => {
    const found = findAhead(passage, cursor, word);
    if (found !== null) {
      cursor = found + 1;
      return;
    }
    // A misread word: step past the expected one only when the next heard word confirms
    // the child moved on. A filler ("um") is followed by the expected word, so it stays put.
    const following = heard[index + 1];
    if (following !== undefined && passage[cursor + 1] === following) cursor += 1;
  });
  return Math.min(cursor, passage.length);
}

function findAhead(passage: readonly string[], from: number, word: string): number | null {
  const last = Math.min(passage.length - 1, from + LOOKAHEAD);
  for (let index = from; index <= last; index += 1) {
    if (passage[index] === word) return index;
  }
  return null;
}
