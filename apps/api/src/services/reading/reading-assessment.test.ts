import { describe, expect, it } from 'vitest';

import { assessOralReading } from '@aria/voice';

import { sightWordsThrough } from '@/curriculum/reading/sight-words.data';

import { spoken } from './__fixtures__/readings.fixture';
import { attributeMiscues, sharedMissPattern } from './attribute-miscues';
import { implausibleAbove } from './norms.data';
import { placedRung, placementPassages } from './placement.service';
import { readingEvidence } from './reading-evidence';
import { fluencyAttempts, masteredIn } from './reading-state';

const AT = new Date('2026-12-21T10:00:00.000Z');
const SILENT_E = 'We made a cake. The cake is on a plate. Let us bake the same cake.';
const assess = (words: ReturnType<typeof spoken>, speaker: 'expected' | 'uncertain' = 'expected') =>
  assessOralReading({ passage: SILENT_E, words, onTaskMs: 30_000, speaker });

describe('when a reading is evidence (P4-04)', () => {
  it('trusts a clear reading by the expected child', () => {
    expect(readingEvidence(assess(spoken(SILENT_E)), { grade: '2', at: AT })).toMatchObject({
      durable: true,
      accuracy: 1,
    });
  });

  it('never trusts an uncertain speaker or a low-confidence result', () => {
    expect(
      readingEvidence(assess(spoken(SILENT_E), 'uncertain'), { grade: '2', at: AT }),
    ).toMatchObject({ durable: false, reason: 'low_confidence' });
    expect(
      readingEvidence(assess(spoken(SILENT_E, { confidence: 0.4 })), { grade: '2', at: AT }),
    ).toMatchObject({ durable: false, reason: 'low_confidence' });
  });

  it('treats under half right as not reading this text, and a zero-word reading as nothing', () => {
    const wrong = Object.fromEntries([...Array(10).keys()].map((index) => [index, 'blah']));
    expect(
      readingEvidence(assess(spoken(SILENT_E, { say: wrong })), { grade: '2', at: AT }).durable,
    ).toBe(false);
    const silent = assessOralReading({
      passage: SILENT_E,
      words: [],
      onTaskMs: 30_000,
      speaker: 'expected',
    });
    expect(silent.wcpm).toBe(0);
    expect(readingEvidence(silent, { grade: '2', at: AT }).durable).toBe(false);
  });

  it('distrusts a WCPM no child of the grade plausibly reads', () => {
    const fast = assessOralReading({
      passage: SILENT_E,
      words: spoken(SILENT_E),
      onTaskMs: 2_000,
      speaker: 'expected',
    });
    expect(fast.wcpm).toBeGreaterThan(implausibleAbove('2', AT));
    expect(readingEvidence(fast, { grade: '2', at: AT })).toMatchObject({
      durable: false,
      reason: 'implausible_wcpm',
    });
  });

  it('scores a self-correction as correct: "cake — no, cape" is not an error', () => {
    const corrected = assess(spoken(SILENT_E, { add: { 3: ['cape'] } }));
    expect(corrected.wordsCorrect).toBe(16);
    expect(readingEvidence(corrected, { grade: '2', at: AT }).accuracy).toBe(1);
  });
});

describe('which patterns the misses share (P4-04)', () => {
  const taught = new Set([
    'CVC_SHORT_A',
    'CVC_SHORT_E',
    'CVC_SHORT_I',
    'CVC_SHORT_O',
    'CVC_SHORT_U',
    'DIGRAPH_SH',
    'BLEND_L',
    'CVCE_A',
  ]);
  const sightWords = sightWordsThrough(4);

  it('puts two silent-e misses down to silent e once, for one hint', () => {
    const reading = assess(spoken(SILENT_E, { say: { 1: 'mad', 3: 'cak' } }));
    const attribution = attributeMiscues({
      passage: SILENT_E,
      aligned: reading.aligned,
      sightWords,
      taught,
    });
    expect(attribution.patterns.find((tally) => tally.code === 'CVCE_A')).toMatchObject({
      missed: 2,
    });
    expect(sharedMissPattern(attribution)).toBe('CVCE_A');
    expect(attribution.untaughtMisses).toEqual([]);
  });

  it('names a miss on a pattern the child was never taught', () => {
    const reading = assess(spoken(SILENT_E, { say: { 1: 'mad' } }));
    const attribution = attributeMiscues({
      passage: SILENT_E,
      aligned: reading.aligned,
      sightWords,
      taught: new Set(['CVC_SHORT_A']),
    });
    expect(attribution.untaughtMisses).toContainEqual({ word: 'made', pattern: 'CVCE_A' });
  });
});

describe('what a durable reading moves (P4-04)', () => {
  it('scores fluency from the lower bound: rungs reached are right, the next one up wrong', () => {
    expect(fluencyAttempts(45)).toEqual([
      { skillCode: 'FL.WCPM.30', correct: true },
      { skillCode: 'FL.WCPM.60', correct: false },
    ]);
    expect(fluencyAttempts(10)).toEqual([{ skillCode: 'FL.WCPM.30', correct: false }]);
  });

  it('masters a pattern only after two readings at 95% or better', () => {
    const clean = [{ code: 'CVCE_A', seen: 10, missed: 0 }];
    const shaky = [{ code: 'CVCE_A', seen: 10, missed: 3 }];
    expect(masteredIn([clean], 'CVCE_A')).toBe(false);
    expect(masteredIn([clean, clean], 'CVCE_A')).toBe(true);
    expect(masteredIn([clean, shaky], 'CVCE_A')).toBe(false);
  });
});

describe('placement (P4-04)', () => {
  it('offers one passage at each of rungs 1, 2 and 3', () => {
    expect(placementPassages().map((item) => item.rung)).toEqual([1, 2, 3]);
  });

  it('places at the highest rung read at 90% or better, from durable readings only', () => {
    expect(
      placedRung([
        { rung: 1, durable: true, accuracy: 0.95 },
        { rung: 2, durable: true, accuracy: 0.92 },
        { rung: 3, durable: true, accuracy: 0.6 },
      ]),
    ).toBe(2);
    expect(
      placedRung([
        { rung: 1, durable: true, accuracy: 0.95 },
        { rung: 3, durable: false, accuracy: 1 },
      ]),
    ).toBe(1);
    expect(placedRung([{ rung: 1, durable: false, accuracy: 1 }])).toBe(0);
  });
});
