import type { SkillStateRepository } from '@/repositories/skill-state.repository';

import type { WritingBand, WritingRung } from './focus-taxonomy';

/**
 * P4-07: what to write about, and how much. The rung comes from the child's WR.* skill state,
 * never from asking them: the lowest rung of their band's ladder they are not yet secure on,
 * or the top rung once they are secure on all of it.
 *
 * The prompts are reviewed text. None asks where a child lives, goes to school or what their
 * family is called: a writing prompt that invites personal information is a privacy bug.
 */
export type WritingPrompt = Readonly<{ id: string; rung: WritingRung; text: string }>;

/** Above the scheduler's "shaky" band (0.3–0.6): a rung the child reliably manages. */
const SECURE_STRENGTH = 0.8;

const LADDERS: Readonly<Record<WritingBand, readonly WritingRung[]>> = {
  middle: ['WR.SENTENCE', 'WR.SENTENCES', 'WR.PARAGRAPH'],
  senior: ['WR.PARAGRAPH', 'WR.SHORT_PIECE'],
};

export const WRITING_PROMPTS: readonly WritingPrompt[] = [
  {
    id: 'sentence-animal',
    rung: 'WR.SENTENCE',
    text: 'Write one sentence about an animal you like.',
  },
  {
    id: 'sentence-food',
    rung: 'WR.SENTENCE',
    text: 'Write one sentence about your favorite food.',
  },
  {
    id: 'sentence-weather',
    rung: 'WR.SENTENCE',
    text: 'Write one sentence about the weather today.',
  },
  {
    id: 'sentences-place',
    rung: 'WR.SENTENCES',
    text: 'Write three sentences about a place you like to visit.',
  },
  {
    id: 'sentences-game',
    rung: 'WR.SENTENCES',
    text: 'Write three sentences about a game you like to play.',
  },
  {
    id: 'sentences-pet',
    rung: 'WR.SENTENCES',
    text: 'Write three sentences about a pet you would like to have.',
  },
  {
    id: 'paragraph-helped',
    rung: 'WR.PARAGRAPH',
    text: 'Write a paragraph about a time you helped someone.',
  },
  {
    id: 'paragraph-learn',
    rung: 'WR.PARAGRAPH',
    text: 'Write a paragraph about something you want to learn to do.',
  },
  {
    id: 'paragraph-season',
    rung: 'WR.PARAGRAPH',
    text: 'Write a paragraph about your favorite season and why you like it.',
  },
  {
    id: 'piece-found',
    rung: 'WR.SHORT_PIECE',
    text: 'Write a short story about finding something surprising, with a beginning, a middle and an end.',
  },
  {
    id: 'piece-door',
    rung: 'WR.SHORT_PIECE',
    text: 'Write a short story that starts with a door that was never there before.',
  },
  {
    id: 'piece-invention',
    rung: 'WR.SHORT_PIECE',
    text: 'Write a short piece about an invention that would make school days easier.',
  },
];

export function createWritingPromptService(deps: {
  skills: Pick<SkillStateRepository, 'listForStudent'>;
}): Readonly<{
  rungFor(studentId: string, band: WritingBand): Promise<WritingRung>;
  /** The next prompt for the rung, after the one used last time, so a child does not get the
   *  same prompt twice in a row. */
  promptFor(rung: WritingRung, lastPromptText: string | null): WritingPrompt;
  findById(id: string): WritingPrompt | null;
}> {
  return {
    rungFor: async (studentId, band) => {
      const states = await deps.skills.listForStudent(studentId);
      const strength = new Map(states.map((state) => [state.skillCode, state.strength]));
      const ladder = LADDERS[band];
      return (
        ladder.find((rung) => (strength.get(rung) ?? 0) < SECURE_STRENGTH) ??
        ladder[ladder.length - 1] ??
        'WR.SENTENCE'
      );
    },
    promptFor: (rung, lastPromptText) => {
      const options = WRITING_PROMPTS.filter((prompt) => prompt.rung === rung);
      const last = options.findIndex((prompt) => prompt.text === lastPromptText);
      const next = options[(last + 1) % options.length];
      if (next === undefined) throw new Error(`No writing prompt for ${rung}`);
      return next;
    },
    findById: (id) => WRITING_PROMPTS.find((prompt) => prompt.id === id) ?? null,
  };
}
