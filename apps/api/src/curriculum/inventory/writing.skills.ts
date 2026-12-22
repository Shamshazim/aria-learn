import type { Skill } from '@aria/shared';

/**
 * The writing ladder (P4-07, `master-plan.md` §6.2): letters and words with tiles in TK–2
 * (P4-08), one sentence, several sentences, a paragraph, a short piece. The two rungs P4-07
 * added (`WR.LETTER`, `WR.SENTENCES`) have no lesson note yet, so nothing offers them as a
 * class; the writing coach picks its rung from skill state, never from the picker.
 */
export const WRITING_SKILLS = [
  {
    id: 'skill-wr-letter',
    subject: 'writing',
    strand: 'composition',
    code: 'WR.LETTER',
    name: 'Write a letter for its sound',
    band: 'early',
    prerequisites: [],
    lessonRef: null,
    visualKinds: [],
  },
  {
    id: 'skill-wr-word',
    subject: 'writing',
    strand: 'composition',
    code: 'WR.WORD',
    name: 'Write one word for an idea',
    band: 'early',
    prerequisites: ['WR.LETTER'],
    lessonRef: 'lesson-wr-word',
    visualKinds: [],
  },
  {
    id: 'skill-wr-sentence',
    subject: 'writing',
    strand: 'composition',
    code: 'WR.SENTENCE',
    name: 'Write one complete sentence',
    band: 'early',
    prerequisites: ['WR.WORD'],
    lessonRef: 'lesson-wr-sentence',
    visualKinds: [],
  },
  {
    id: 'skill-wr-sentences',
    subject: 'writing',
    strand: 'composition',
    code: 'WR.SENTENCES',
    name: 'Write several sentences about one idea',
    band: 'middle',
    prerequisites: ['WR.SENTENCE'],
    lessonRef: null,
    visualKinds: [],
  },
  {
    id: 'skill-wr-paragraph',
    subject: 'writing',
    strand: 'composition',
    code: 'WR.PARAGRAPH',
    name: 'Write a focused paragraph',
    band: 'middle',
    prerequisites: ['WR.SENTENCES'],
    lessonRef: 'lesson-wr-paragraph',
    visualKinds: [],
  },
  {
    id: 'skill-wr-short-piece',
    subject: 'writing',
    strand: 'composition',
    code: 'WR.SHORT_PIECE',
    name: 'Write a short piece with a beginning, middle, and end',
    band: 'senior',
    prerequisites: ['WR.PARAGRAPH'],
    lessonRef: 'lesson-wr-short-piece',
    visualKinds: [],
  },
] as const satisfies readonly Skill[];
