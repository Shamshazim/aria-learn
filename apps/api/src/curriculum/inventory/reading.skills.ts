import type { Skill } from '@aria/shared';

/**
 * The reading ladder (P4-01, `master-plan.md` §4.4, §6.1): phonological awareness, phonics,
 * fluency and comprehension, with prerequisites forming one chain a child climbs rung by rung.
 *
 * Six of these have a lesson note and are taught today. The other ten (`lessonRef: null`) are
 * rungs of the graph only: no lesson is written for them yet, so the picker never offers them
 * (`classes.service`) and nothing schedules them until a child has state in one. Their lessons
 * arrive with the Phase 4 teaching tickets (P4-03, P4-05).
 */
function rung(
  code: string,
  name: string,
  prerequisites: readonly string[],
  extra: Readonly<{ band?: Skill['band']; lessonRef?: string }> = {},
): Skill {
  return {
    id: `skill-${code.toLowerCase().replaceAll(/[._]/g, '-')}`,
    subject: 'reading',
    strand: strandOf(code),
    code,
    name,
    band: extra.band ?? 'early',
    prerequisites,
    lessonRef: extra.lessonRef ?? null,
    visualKinds: [],
  };
}

/** The strand is the code's prefix, so a skill cannot be filed under the wrong one. */
const STRANDS: Readonly<Record<string, string>> = {
  PA: 'phonological-awareness',
  PH: 'phonics',
  FL: 'fluency',
  CMP: 'comprehension',
};

function strandOf(code: string): string {
  const strand = STRANDS[code.split('.')[0] ?? ''];
  if (strand === undefined) throw new Error(`Reading skill ${code} has no strand prefix`);
  return strand;
}

/** Where the ladder starts: the only reading skills allowed to have no prerequisites. */
export const READING_ENTRY_SKILLS = ['PA.RHYME', 'CMP.RETELL'] as const;

export const READING_SKILLS: readonly Skill[] = [
  rung('PA.RHYME', 'Hear rhyme', [], { lessonRef: 'lesson-pa-rhyme' }),
  rung('PA.SYLLABLE', 'Clap the syllables in a word', ['PA.RHYME']),
  rung('PA.FIRST_SOUND', 'Hear the first sound in a word', ['PA.SYLLABLE']),
  rung('PA.BLEND', 'Blend three sounds into a word', ['PA.FIRST_SOUND'], {
    lessonRef: 'lesson-pa-blend',
  }),
  rung('PH.LETTER_SOUND', 'Match each letter to its sound', ['PA.FIRST_SOUND']),
  rung('PH.CVC', 'Decode consonant-vowel-consonant words', ['PA.BLEND', 'PH.LETTER_SOUND'], {
    lessonRef: 'lesson-ph-cvc',
  }),
  rung('PH.DIGRAPH', 'Decode words with consonant digraphs', ['PH.CVC']),
  rung('PH.BLEND', 'Decode words with consonant blends', ['PH.DIGRAPH']),
  rung('PH.SILENT_E', 'Decode words with silent e', ['PH.CVC'], {
    lessonRef: 'lesson-ph-silent-e',
  }),
  rung('PH.VOWEL_TEAM', 'Decode words with vowel teams', ['PH.SILENT_E', 'PH.BLEND']),
  rung('FL.WCPM.30', 'Read a decodable passage at 30 words per minute', ['PH.CVC']),
  rung(
    'FL.WCPM.60',
    'Read a decodable passage at 60 words per minute',
    ['PH.SILENT_E', 'FL.WCPM.30'],
    {
      lessonRef: 'lesson-fl-wcpm-60',
    },
  ),
  rung('FL.WCPM.90', 'Read a passage at 90 words per minute', ['PH.VOWEL_TEAM', 'FL.WCPM.60']),
  rung('CMP.RETELL', 'Retell a short story', [], { lessonRef: 'lesson-cmp-retell' }),
  rung('CMP.PREDICT', 'Say what will happen next in a story', ['CMP.RETELL']),
  rung('CMP.INFER', 'Work out what a story does not say', ['CMP.PREDICT'], {
    band: 'middle',
  }),
];
