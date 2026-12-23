import { describe, expect, it } from 'vitest';

import { tutorMoveSchema } from '@aria/shared';
import type { ReadingDecision } from '@aria/tutor';
import { assessOralReading } from '@aria/voice';

import { sequentialUuids } from '@/lib/ids';
import { createQualityGate } from '@/quality';
import { passesGate } from '@/services/content/generate-text';
import { createMoveFactory } from '@/services/moves/move-factory';

import { spoken } from './__fixtures__/readings.fixture';
import { readingMoves } from './reading-moves';

const PASSAGE = 'We made a cake. The cake is on a plate. Let us bake the same cake.';
const factory = () =>
  createMoveFactory({
    ids: sequentialUuids(),
    clock: { now: () => new Date('2026-12-23T10:00:00.000Z') },
    sessionId: '00000000-0000-4000-8000-0000000000a1',
  });
const gate = createQualityGate(() => ({ safe: true, categories: [] }));
const aligned = assessOralReading({
  passage: PASSAGE,
  words: spoken(PASSAGE, { say: { 5: 'cak', 12: 'bak' } }),
  onTaskMs: 20_000,
  speaker: 'expected',
}).aligned;

const DECISIONS: readonly ReadingDecision[] = [
  { kind: 'thank', reason: 'uncertain_speaker' },
  { kind: 'check_in', reason: 'low_confidence' },
  { kind: 'switch', reason: 'untaught_pattern', pattern: 'TEAM_AI_AY' },
  { kind: 'hint', reason: 'shared_miss', pattern: 'CVCE_A' },
  { kind: 'praise', reason: 'read_well' },
  { kind: 'praise', reason: 'kept_going' },
];

describe('what Aria says after a reading (P4-04)', () => {
  it.each(DECISIONS)('says something valid and gated for $kind ($reason)', (decision) => {
    const { moves } = readingMoves(factory(), {
      decision,
      skillId: 'PH.SILENT_E',
      passage: PASSAGE,
      aligned,
    });
    expect(moves.length).toBeGreaterThan(0);
    for (const move of moves) {
      expect(tutorMoveSchema.safeParse(move).success).toBe(true);
      expect(
        passesGate(gate, move.speech?.text ?? '', 'early', { generated: false }),
        move.speech?.text,
      ).toBe(true);
    }
  });

  it('praises a word the child actually read, and never praises a reading someone else did', () => {
    const praise = readingMoves(factory(), {
      decision: { kind: 'praise', reason: 'read_well' },
      skillId: 'PH.SILENT_E',
      passage: PASSAGE,
      aligned,
    }).moves[0];
    expect(praise).toMatchObject({ kind: 'PRAISE', because: 'You read "plate" just right.' });
    const thank = readingMoves(factory(), {
      decision: { kind: 'thank', reason: 'uncertain_speaker' },
      skillId: 'PH.SILENT_E',
      passage: PASSAGE,
      aligned,
    }).moves;
    expect(thank.map((move) => move.kind)).toEqual(['SAY']);
  });

  it('gives one hint, then asks for the sentence with the miss again, with no vocabulary hint', () => {
    const built = readingMoves(factory(), {
      decision: { kind: 'hint', reason: 'shared_miss', pattern: 'CVCE_A' },
      skillId: 'PH.SILENT_E',
      passage: PASSAGE,
      aligned,
    });
    expect(built.moves.map((move) => move.kind)).toEqual(['HINT', 'LISTEN']);
    expect(built.reread).toBe('The cake is on a plate.');
    const listen = built.moves[1];
    expect(listen).toMatchObject({
      purpose: 'read_aloud',
      display: [{ type: 'passage', body: 'The cake is on a plate.' }],
    });
    expect(listen !== undefined && 'vocabularyHint' in listen).toBe(false);
  });
});
