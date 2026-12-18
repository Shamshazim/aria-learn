import { describe, expect, it } from 'vitest';

import { PHONICS_PATTERNS } from '@/curriculum/reading/phonics-patterns.data';
import { SIGHT_WORDS, sightWordsThrough } from '@/curriculum/reading/sight-words.data';
import type { PhonicsPattern } from '@/types/reading';

import { createTaughtPatternsService } from './taught-patterns.service';

const stored = (code: string): PhonicsPattern => {
  const seed = PHONICS_PATTERNS.find((pattern) => pattern.code === code);
  if (seed === undefined) throw new Error(`no pattern ${code}`);
  return { ...seed, id: `id-${code}` };
};

const serviceWith = (patterns: readonly PhonicsPattern[]) =>
  createTaughtPatternsService({ studentPhonics: { listTaught: () => Promise.resolve(patterns) } });

describe('taughtPatternsFor (P4-01)', () => {
  it('answers a child nobody has taught with the empty set and rung 0 sight words', async () => {
    await expect(serviceWith([]).taughtPatternsFor('child-1')).resolves.toEqual({
      patterns: [],
      sightWords: SIGHT_WORDS[0],
      rung: 0,
    });
  });

  it('returns the taught patterns in ladder order, and the sight words up to the highest rung', async () => {
    const taught = [stored('CVC_SHORT_A'), stored('CVC_SHORT_I'), stored('DIGRAPH_SH')];

    const result = await serviceWith(taught).taughtPatternsFor('child-1');

    expect(result.patterns.map((pattern) => pattern.code)).toEqual([
      'CVC_SHORT_A',
      'CVC_SHORT_I',
      'DIGRAPH_SH',
    ]);
    expect(result.rung).toBe(2);
    expect(result.sightWords).toEqual(sightWordsThrough(2));
  });
});
