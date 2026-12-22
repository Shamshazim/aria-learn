import type { WritingFocus } from '@/types/writing';

import type { WritingAnalysis } from './text-analysis';

/** P4-07: the writing ladder above the early band (TK–2 writes with tiles, P4-08). */
export type WritingRung = 'WR.SENTENCE' | 'WR.SENTENCES' | 'WR.PARAGRAPH' | 'WR.SHORT_PIECE';
export type WritingBand = 'middle' | 'senior';

/**
 * One thing a note can be about (`master-plan.md` §6.2: "One specific improvement, and a
 * reason"). `obvious` is the deterministic pre-check: when it holds, the note is about this and
 * the model only words it. `measure` (higher is better) is what the rewrite is judged on, and
 * `improved` says what changed in numbers the code counted — never the model's impression.
 *
 * The notes and reasons are reviewed text: they are what a child sees when the model is down
 * or its note fails the gate, so each names one thing, gives one reason, and grades nothing.
 */
export type Focus = Readonly<{
  id: WritingFocus;
  bands: readonly WritingBand[];
  obvious?: (analysis: WritingAnalysis, rung: WritingRung) => boolean;
  measure?: (analysis: WritingAnalysis) => number;
  note: string;
  reason: string;
  improved?: (before: WritingAnalysis, after: WritingAnalysis) => string;
}>;

const BOTH: readonly WritingBand[] = ['middle', 'senior'];
const MIN_WORDS: Readonly<Record<WritingRung, number>> = {
  'WR.SENTENCE': 5,
  'WR.SENTENCES': 15,
  'WR.PARAGRAPH': 30,
  'WR.SHORT_PIECE': 60,
};
const more = (count: number, one: string, many: string): string =>
  count === 1 ? one : many.replace('{n}', String(count));

/** In the order the pre-checks run: the first obvious focus is the note. */
export const FOCUSES: readonly Focus[] = [
  {
    id: 'ending_punctuation',
    bands: BOTH,
    obvious: (a) => a.sentences.length > 0 && a.endedSentences < a.sentences.length,
    measure: (a) => a.endedSentences - a.sentences.length,
    note: 'Put a period, question mark or exclamation mark at the end of each sentence.',
    reason: 'It tells your reader where to stop and take a breath.',
    improved: (before, after) =>
      after.endedSentences === after.sentences.length
        ? 'Every sentence has an ending mark now.'
        : more(
            after.endedSentences - before.endedSentences,
            'One more sentence ends with a period now.',
            '{n} more sentences end with a period now.',
          ),
  },
  {
    id: 'capital_start',
    bands: BOTH,
    obvious: (a) => a.lowercaseStarts > 0,
    measure: (a) => -a.lowercaseStarts,
    note: 'Start each sentence with a capital letter.',
    reason: 'A capital letter shows your reader where a new sentence begins.',
    improved: (before, after) =>
      after.lowercaseStarts === 0
        ? 'All of your sentences start with a capital now.'
        : more(
            before.lowercaseStarts - after.lowercaseStarts,
            'One more sentence starts with a capital letter now.',
            '{n} more sentences start with a capital letter now.',
          ),
  },
  {
    id: 'one_sentence_paragraph',
    bands: BOTH,
    obvious: (a, rung) => rung === 'WR.PARAGRAPH' && a.sentences.length === 1,
    measure: (a) => a.sentences.length,
    note: 'Add two more lines that tell more about your idea.',
    reason: 'More lines help your reader learn more about it.',
    improved: (_before, after) =>
      `Your paragraph has ${String(after.sentences.length)} sentences now.`,
  },
  {
    id: 'sentence_starts',
    bands: BOTH,
    obvious: (a) => a.sentences.length >= 3 && a.distinctStarters === 1,
    measure: (a) => a.distinctStarters,
    note: 'Try starting one sentence with a new word.',
    reason: 'New starts make your writing more fun to read.',
    improved: (_before, after) =>
      `Your sentences start ${String(after.distinctStarters)} different ways now.`,
  },
  {
    id: 'run_on',
    bands: BOTH,
    obvious: (a) => a.longestSentenceWords >= 30,
    measure: (a) => -a.longestSentenceWords,
    note: 'Split your longest sentence into two shorter ones.',
    reason: 'Shorter sentences are easier for your reader to follow.',
    improved: (before, after) =>
      `Your longest sentence is ${String(before.longestSentenceWords - after.longestSentenceWords)} words shorter now.`,
  },
  {
    id: 'add_detail',
    bands: BOTH,
    obvious: (a, rung) => a.words.length < MIN_WORDS[rung],
    measure: (a) => a.words.length,
    note: 'Add one detail that helps your reader picture it.',
    reason: 'Details help your reader see what you see.',
    improved: (before, after) =>
      more(
        after.words.length - before.words.length,
        'You added a word, and it helps me picture it.',
        'You added {n} words, and they help me picture it.',
      ),
  },
  {
    id: 'paragraphs',
    bands: ['senior'],
    obvious: (a) => a.words.length >= 120 && a.paragraphs === 1,
    measure: (a) => a.paragraphs,
    note: 'Split your writing into paragraphs, one for each main idea.',
    reason: 'Paragraphs give your reader a place to rest.',
    improved: (_before, after) => `Your writing is in ${String(after.paragraphs)} paragraphs now.`,
  },
  {
    id: 'repeated_word',
    bands: BOTH,
    obvious: (a) => a.words.length >= 15 && (a.mostRepeated?.count ?? 0) >= 3,
    measure: (a) => -(a.mostRepeated?.count ?? 0),
    note: 'Swap one of the words you used a lot for a different word.',
    reason: 'New words keep your reader interested.',
    improved: (before) =>
      `You found other words instead of saying "${before.mostRepeated?.word ?? 'it'}" again.`,
  },
  {
    id: 'linking_words',
    bands: BOTH,
    measure: (a) => a.linkingWords,
    note: 'Join two of your ideas with a word like because, then or so.',
    reason: 'Linking words show how your ideas fit together.',
    improved: (before, after) =>
      more(
        after.linkingWords - before.linkingWords,
        'You joined two ideas with a linking word now.',
        'You joined your ideas with {n} linking words now.',
      ),
  },
  {
    id: 'feelings',
    bands: BOTH,
    measure: (a) => a.feelingWords,
    note: 'Add a sentence that tells how someone feels.',
    reason: 'Feelings help your reader care about what happens.',
    improved: () => 'You told your reader how someone feels now.',
  },
  {
    id: 'dialogue',
    bands: ['senior'],
    measure: (a) => (a.hasQuotes ? 1 : 0),
    note: 'Put quotation marks around the words people say.',
    reason: 'Quotation marks show exactly who is talking.',
    improved: () => 'You put quotation marks around what people say now.',
  },
  {
    id: 'beginning',
    bands: BOTH,
    note: 'Give your writing a first sentence that tells what it is about.',
    reason: 'A clear start tells your reader what to expect.',
  },
  {
    id: 'ending',
    bands: BOTH,
    note: 'Add a last sentence that wraps up your writing.',
    reason: 'An ending lets your reader know you are finished.',
  },
  {
    id: 'word_choice',
    bands: BOTH,
    note: 'Change one plain word to a more exact one.',
    reason: 'Exact words paint a clearer picture.',
  },
  {
    id: 'stay_on_topic',
    bands: BOTH,
    note: 'Take out the sentence that is not about your topic.',
    reason: 'Staying on one topic keeps your writing clear.',
  },
];

export function focusById(id: WritingFocus): Focus {
  const focus = FOCUSES.find((item) => item.id === id);
  if (focus === undefined) throw new Error(`Unknown writing focus ${id}`);
  return focus;
}

/** The first obvious focus for this band and rung, or null when nothing stands out. */
export function obviousFocus(
  analysis: WritingAnalysis,
  band: WritingBand,
  rung: WritingRung,
): Focus | null {
  return (
    FOCUSES.find(
      (focus) => focus.bands.includes(band) && focus.obvious?.(analysis, rung) === true,
    ) ?? null
  );
}

/** When nothing is obvious and the model cannot help: a safe note for the rung. */
export function defaultFocus(rung: WritingRung): Focus {
  const byRung: Readonly<Record<WritingRung, WritingFocus>> = {
    'WR.SENTENCE': 'add_detail',
    'WR.SENTENCES': 'linking_words',
    'WR.PARAGRAPH': 'add_detail',
    'WR.SHORT_PIECE': 'ending',
  };
  return focusById(byRung[rung]);
}
