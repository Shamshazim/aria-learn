import { describe, expect, it } from 'vitest';

import { promptRegistry } from '@/ai/prompts/registry';
import type { PromptName } from '@/ai/prompts/types';

const EXPECTED_PROMPTS: Readonly<
  Record<PromptName, { tier: 'TEACH' | 'FAST'; version?: string; jsonMode?: boolean }>
> = {
  'classify-intent': { tier: 'FAST', version: '1.1.0' },
  'classify-safety': { tier: 'FAST' },
  explain: { tier: 'TEACH' },
  'grade-short-answer': { tier: 'FAST', version: '1.1.0' },
  hint: { tier: 'FAST' },
  // P3-03: a parent reads it once a week; it is written with the teaching model.
  'learner-brief': { tier: 'TEACH', version: '1.0.0' },
  'memory-proposals': { tier: 'TEACH', version: '1.1.0' },
  // P4-03: a decodable passage; the filter, not the prompt, is what guarantees it.
  passage: { tier: 'TEACH' },
  'plan-move': { tier: 'TEACH' },
  'practice-item': { tier: 'TEACH', version: '1.2.0' },
  // 1.1.0: P3-03 put this week's learner brief into the situation.
  respond: { tier: 'TEACH', version: '1.1.0' },
  // P2H-07: the streamed twin returns prose, because JSON cannot be cut at a full stop.
  'respond-stream': { tier: 'TEACH', version: '1.1.0', jsonMode: false },
  // P4-07: one note on a child's writing, with the teaching model.
  'writing-note': { tier: 'TEACH' },
};
const PROMPT_NAMES = [
  'classify-intent',
  'classify-safety',
  'explain',
  'grade-short-answer',
  'hint',
  'learner-brief',
  'memory-proposals',
  'passage',
  'plan-move',
  'practice-item',
  'respond',
  'respond-stream',
  'writing-note',
] as const satisfies readonly PromptName[];

describe('promptRegistry', () => {
  it('registers every named prompt with its required tier and version', () => {
    expect(Object.keys(promptRegistry).sort()).toEqual(Object.keys(EXPECTED_PROMPTS).sort());
    for (const name of PROMPT_NAMES) {
      expect(promptRegistry[name]).toMatchObject({
        name,
        tier: EXPECTED_PROMPTS[name].tier,
        version: EXPECTED_PROMPTS[name].version ?? '1.0.0',
        jsonMode: EXPECTED_PROMPTS[name].jsonMode ?? true,
      });
    }
  });

  it('uses strict typed output schemas for every definition', () => {
    expect(
      promptRegistry['classify-safety'].outputSchema.safeParse({ verdict: 'safe' }).success,
    ).toBe(true);
    expect(
      promptRegistry.hint.outputSchema.safeParse({ hint: 'Count on.', extra: true }).success,
    ).toBe(false);
    expect(
      promptRegistry['practice-item'].outputSchema.safeParse({
        prompt: '2 + 2',
        answer: '4',
        options: [
          { id: 'a', text: '3' },
          { id: 'b', text: '4' },
          { id: 'c', text: '5' },
        ],
        answerKey: 'b',
      }).success,
    ).toBe(true);
    expect(
      promptRegistry['grade-short-answer'].outputSchema.safeParse({
        verdict: 'incorrect',
        feedback: 'Try again.',
      }).success,
    ).toBe(true);
    expect(
      promptRegistry.explain.outputSchema.safeParse({ explanation: 'Use groups.' }).success,
    ).toBe(true);
  });
});
