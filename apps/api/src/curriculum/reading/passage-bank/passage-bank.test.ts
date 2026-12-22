import { describe, expect, it } from 'vitest';

import { PHONICS_PATTERNS } from '@/curriculum/reading/phonics-patterns.data';
import { sightWordsThrough } from '@/curriculum/reading/sight-words.data';
import { createQualityGate } from '@/quality';
import { checkDecodable } from '@/quality/decodable';
import { tokenize } from '@/quality/decodable/normalize';
import { featured, gatePassage, patternsOf } from '@/services/reading/passage-check';
import type { TaughtPatterns } from '@/types/reading';

import { PASSAGE_BANK, bankContentId } from '.';

/** P4-03: the reviewed bank, iterated. Every passage is checked against what it claims. */
const gate = createQualityGate(() => ({ safe: true, categories: [] }));
const RUNG = new Map(PHONICS_PATTERNS.map((pattern) => [pattern.code, pattern.rung]));

/** Exactly the declared patterns and the sight words of the target's rung — nothing more. */
function declared(passage: (typeof PASSAGE_BANK)[number]): TaughtPatterns {
  const rung = RUNG.get(passage.target) ?? 0;
  const patterns = PHONICS_PATTERNS.filter((pattern) =>
    passage.patterns.includes(pattern.code),
  ).map((pattern) => ({ ...pattern, id: pattern.code }));
  return { patterns, sightWords: sightWordsThrough(rung), rung };
}

describe('the passage bank (P4-03)', () => {
  it('has at least five passages for every pattern on rungs 1–4', () => {
    for (const pattern of PHONICS_PATTERNS.filter((item) => item.rung <= 4)) {
      const count = PASSAGE_BANK.filter((passage) => passage.target === pattern.code).length;
      expect(count, pattern.code).toBeGreaterThanOrEqual(5);
    }
  });

  it('gives every passage its own id and content id', () => {
    expect(new Set(PASSAGE_BANK.map((passage) => passage.id)).size).toBe(PASSAGE_BANK.length);
    const ids = PASSAGE_BANK.map((passage) => bankContentId(passage.id));
    expect(new Set(ids).size).toBe(PASSAGE_BANK.length);
    expect(
      ids.every((id) =>
        /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(id),
      ),
    ).toBe(true);
    expect(bankContentId('cvc-short-a-1')).toBe(bankContentId('cvc-short-a-1'));
  });

  describe.each(PASSAGE_BANK)('$id', (passage) => {
    const taught = declared(passage);

    it('records exactly the patterns its words need', () => {
      expect([...passage.patterns].sort()).toEqual(patternsOf(passage.text, taught));
    });

    it('passes the decodable filter and the gate against its own declared set', () => {
      expect(checkDecodable({ text: passage.text, taught })).toEqual({ ok: true });
      expect(gatePassage(gate, { text: passage.text, taught, band: 'early', reviewed: true })).toBe(
        true,
      );
    });

    it('features its target at least three times, in 12 to 30 words', () => {
      expect(passage.patterns).toContain(passage.target);
      expect(featured(passage.text, passage.target, taught)).toBeGreaterThanOrEqual(3);
      const words = tokenize(passage.text).length;
      expect(words).toBeGreaterThanOrEqual(12);
      expect(words).toBeLessThanOrEqual(30);
    });

    it('asks nothing beyond its own rung and the ones below it', () => {
      const rung = RUNG.get(passage.target) ?? 0;
      expect(passage.patterns.every((code) => (RUNG.get(code) ?? 99) <= rung)).toBe(true);
    });
  });
});
