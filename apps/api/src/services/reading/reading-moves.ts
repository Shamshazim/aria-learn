import type { TutorMove } from '@aria/shared';
import type { ReadingDecision } from '@aria/tutor';
import type { AlignedWord } from '@aria/voice';

import { PHONICS_PATTERNS } from '@/curriculum/reading/phonics-patterns.data';
import { requiredPatterns } from '@/quality/decodable/classify-word';
import { tokenize } from '@/quality/decodable/normalize';
import type { MoveFactory } from '@/services/moves/move-factory';

/**
 * P4-04: the reviewed words Aria says after a reading. Praise names a word the child actually
 * read right; a hint names the pattern and asks for the one sentence again; nothing here ever
 * grades, and a reading somebody else did is thanked, never praised.
 */
export type ReadingMoveInput = Readonly<{
  decision: ReadingDecision;
  skillId: string;
  passage: string;
  aligned: readonly AlignedWord[];
}>;

export type BuiltReadingMoves = Readonly<{
  moves: readonly TutorMove[];
  /** The sentence to read again, when the move is a hint: the next LISTEN's own passage. */
  reread: string | null;
}>;

export function readingMoves(factory: MoveFactory, input: ReadingMoveInput): BuiltReadingMoves {
  const { decision, skillId } = input;
  const say = (text: string) => ({ speech: { text } });
  switch (decision.kind) {
    case 'thank':
      return {
        moves: [
          factory.make({ kind: 'SAY', skillId, ...say('Thank you for reading that with me.') }),
        ],
        reread: null,
      };
    case 'check_in':
      return {
        moves: [
          factory.make({
            kind: 'CHECK_IN',
            about: 'difficulty',
            expects: 'speech',
            ...say('Was that hard to hear? Let us try a shorter one.'),
          }),
        ],
        reread: null,
      };
    case 'switch':
      return {
        moves: [
          factory.make({
            kind: 'SWITCH',
            fromSkillId: skillId,
            reason: 'The passage used a sound we have not learned yet.',
            ...say('That one had a sound we have not learned yet. Let us do something else.'),
          }),
        ],
        reread: null,
      };
    case 'hint':
      return hint(factory, input, decision.pattern);
    case 'praise': {
      const word = wordReadWell(input.aligned);
      const because =
        word === null ? 'You read the whole passage to me.' : `You read "${word}" just right.`;
      const lead = decision.reason === 'kept_going' ? 'You kept going! ' : '';
      return {
        moves: [factory.make({ kind: 'PRAISE', skillId, because, ...say(`${lead}${because}`) })],
        reread: null,
      };
    }
  }
}

function hint(factory: MoveFactory, input: ReadingMoveInput, pattern: string): BuiltReadingMoves {
  const name = PHONICS_PATTERNS.find((item) => item.code === pattern)?.name ?? 'that sound';
  const sentence = sentenceWithMiss(input.passage, input.aligned, pattern);
  const moves = [
    factory.make({
      kind: 'HINT',
      skillId: input.skillId,
      attempt: 1,
      speech: { text: `Look at ${name.toLowerCase()} again. Read this part once more.` },
    }),
    factory.make({
      kind: 'LISTEN',
      skillId: input.skillId,
      purpose: 'read_aloud',
      expects: 'speech',
      speech: { text: 'Read this to me.' },
      display: [{ type: 'passage', body: sentence }],
    }),
  ];
  return { moves, reread: sentence };
}

/** The longest word read right that needed a taught pattern; a sight word is not the point. */
function wordReadWell(aligned: readonly AlignedWord[]): string | null {
  const candidates = aligned.flatMap((word) =>
    word.result === 'correct' &&
    word.reference !== null &&
    (requiredPatterns(word.reference) ?? []).length > 0
      ? [word.reference]
      : [],
  );
  return candidates.sort((left, right) => right.length - left.length)[0] ?? null;
}

/**
 * The sentence holding the first miss on the pattern, found by where the miss falls in the
 * passage — the same word can appear in several sentences — or the whole passage if none.
 */
function sentenceWithMiss(
  passage: string,
  aligned: readonly AlignedWord[],
  pattern: string,
): string {
  const reference = aligned.filter((word) => word.reference !== null);
  const position = reference.findIndex(
    (word) =>
      (word.result === 'substitution' || word.result === 'omission') &&
      (requiredPatterns(word.reference ?? '') ?? []).includes(pattern),
  );
  if (position < 0) return passage.trim();
  let start = 0;
  for (const sentence of passage.match(/[^.!?]+[.!?]+["']?/g) ?? [passage]) {
    const end = start + tokenize(sentence).length;
    if (position < end) return sentence.trim();
    start = end;
  }
  return passage.trim();
}
