import { describe, expect, it } from 'vitest';

import { readingDecision } from './reading-policy';

const read = {
  speaker: 'expected',
  confidence: 'adequate',
  accuracy: 0.97,
  sharedMiss: null,
} as const;

describe('after a passage is read aloud (P4-04)', () => {
  it('praises a reading done well', () => {
    expect(readingDecision(read)).toEqual({ kind: 'praise', reason: 'read_well' });
  });

  it('never praises reading someone else did', () => {
    expect(readingDecision({ ...read, speaker: 'uncertain' })).toEqual({
      kind: 'thank',
      reason: 'uncertain_speaker',
    });
  });

  it('corrects nothing when the recording cannot be trusted or under half was right', () => {
    expect(readingDecision({ ...read, confidence: 'low' }).kind).toBe('check_in');
    expect(readingDecision({ ...read, accuracy: 0.4 })).toEqual({
      kind: 'check_in',
      reason: 'not_reading_this_text',
    });
  });

  it('gives one hint on a taught pattern two misses share', () => {
    expect(
      readingDecision({ ...read, accuracy: 0.8, sharedMiss: { code: 'CVCE_A', taught: true } }),
    ).toEqual({
      kind: 'hint',
      reason: 'shared_miss',
      pattern: 'CVCE_A',
    });
  });

  it('moves on when the shared miss is a pattern the child was never taught', () => {
    expect(
      readingDecision({ ...read, accuracy: 0.8, sharedMiss: { code: 'TEAM_AI_AY', taught: false } })
        .kind,
    ).toBe('switch');
  });

  it('praises keeping going when misses do not share a pattern', () => {
    expect(readingDecision({ ...read, accuracy: 0.8 })).toEqual({
      kind: 'praise',
      reason: 'kept_going',
    });
  });
});
