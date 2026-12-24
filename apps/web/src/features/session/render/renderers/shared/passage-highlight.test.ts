import { describe, expect, it, vi } from 'vitest';

import { normalizeReadingWord, readingWords } from '@aria/voice';
import type * as Voice from '@aria/voice';

import {
  READING_START,
  followReading,
  passageTokens,
  passageWords,
  type ReadingPosition,
} from './passage-highlight';

vi.mock('@aria/voice', async (importOriginal) => {
  const actual = await importOriginal<typeof Voice>();
  return {
    ...actual,
    readingWords: vi.fn(actual.readingWords),
    normalizeReadingWord: vi.fn(actual.normalizeReadingWord),
  };
});

const PASSAGE = 'The cat sat on the mat. The dog ran to the cat.';
const WORDS = passageWords(PASSAGE);

function hear(drafts: readonly string[], from: ReadingPosition = READING_START): ReadingPosition {
  return drafts.reduce((position, draft) => followReading(WORDS, position, draft), from);
}

describe('following the child through the passage (P4-08)', () => {
  it('moves word by word as the drafts grow, by the assessment’s normalisation', () => {
    expect(hear(['the']).next).toBe(1);
    expect(hear(['the', 'the cat', 'The cat, sat']).next).toBe(3);
  });

  it('starts a new utterance where the last one stopped', () => {
    const first = hear(['the cat sat on the mat']);
    expect(first.next).toBe(6);
    expect(hear(['the', 'the dog', 'the dog ran'], first).next).toBe(9);
  });

  it('treats a revised draft as the same utterance', () => {
    expect(hear(['the cat sad', 'the cat sat on']).next).toBe(4);
  });

  it('jumps forward over a skipped word, but not down the page', () => {
    expect(hear(['the sat']).next).toBe(3);
    expect(hear(['ran']).next).toBe(0);
  });

  it('steps past a misread word once the next word confirms it, and holds on a filler', () => {
    expect(hear(['the cap sat']).next).toBe(3);
    expect(hear(['the um']).next).toBe(1);
    expect(hear(['the um cat']).next).toBe(2);
  });

  it('holds on an empty draft and stops at the end', () => {
    const position = hear(['the cat']);
    expect(followReading(WORDS, position, '  ')).toBe(position);
    expect(hear([PASSAGE, `${PASSAGE} again`]).next).toBe(WORDS.length);
  });

  it('never moves backwards, whatever the recogniser sends', () => {
    const vocabulary = [...WORDS, 'um', 'cap', 'zebra', ''];
    let seed = 7;
    const random = (): number => {
      seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
      return seed / 2_147_483_648;
    };
    for (let run = 0; run < 300; run += 1) {
      let position = READING_START;
      for (let step = 0; step < 12; step += 1) {
        const length = Math.floor(random() * 6);
        const draft = Array.from(
          { length },
          () => vocabulary[Math.floor(random() * vocabulary.length)],
        ).join(' ');
        const next = followReading(WORDS, position, draft);
        expect(next.next).toBeGreaterThanOrEqual(position.next);
        expect(next.next).toBeLessThanOrEqual(WORDS.length);
        position = next;
      }
    }
  });
});

describe('one rule for what a word is', () => {
  it('counts words with @aria/voice’s normalisation, the rule the assessment grades by', () => {
    vi.mocked(readingWords).mockClear();
    vi.mocked(normalizeReadingWord).mockClear();
    followReading(WORDS, READING_START, 'the cat');
    passageTokens('The cat.');
    expect(readingWords).toHaveBeenCalledWith('the cat');
    expect(normalizeReadingWord).toHaveBeenCalledWith('cat.');
  });
});

describe('the passage as drawn', () => {
  it('keeps punctuation on screen and counts only real words', () => {
    const tokens = passageTokens('Sam ran — fast!');
    expect(tokens.map((token) => token.text)).toEqual(['Sam', ' ', 'ran', ' ', '—', ' ', 'fast!']);
    expect(tokens.map((token) => token.word)).toEqual([0, null, 1, null, null, null, 2]);
    expect(passageWords('Sam ran — fast!')).toEqual(['sam', 'ran', 'fast']);
  });
});
