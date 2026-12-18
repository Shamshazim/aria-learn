/**
 * Irregular words a child may meet before the pattern that spells them is taught (P4-01).
 *
 * Decodable text is checked against a child's taught patterns (P4-02), and almost no sentence
 * can be written without "the", "said" or "was". These are the exceptions, released a rung at a
 * time: rung 0's before anything is taught, and each later rung's once a pattern on it is.
 * Lower case; a word appears on one rung only.
 */
export const SIGHT_WORDS: Readonly<Record<0 | 1 | 2 | 3 | 4 | 5 | 6, readonly string[]>> = {
  0: [
    'a',
    'i',
    'the',
    'is',
    'to',
    'of',
    'said',
    'you',
    'was',
    'are',
    'he',
    'she',
    'we',
    'me',
    'be',
  ],
  1: [
    'do',
    'my',
    'by',
    'go',
    'no',
    'so',
    'they',
    'what',
    'who',
    'have',
    'give',
    'live',
    'put',
    'want',
  ],
  2: [
    'one',
    'once',
    'two',
    'come',
    'some',
    'here',
    'there',
    'where',
    'were',
    'from',
    'your',
    'four',
  ],
  3: ['could', 'would', 'should', 'many', 'any', 'again', 'been', 'because', 'very', 'friend'],
  4: ['done', 'gone', 'love', 'move', 'eye', 'laugh', 'buy', 'though', 'through', 'does'],
  5: ['people', 'water', 'mother', 'father', 'brother', 'answer', 'busy', 'enough', 'thought'],
  6: ['island', 'ocean', 'special', 'minute', 'machine', 'beautiful'],
};

/** Every sight word allowed at `rung`: rung 0's and each rung up to it, in ladder order. */
export function sightWordsThrough(rung: number): readonly string[] {
  return Object.entries(SIGHT_WORDS)
    .filter(([level]) => Number(level) <= rung)
    .flatMap(([, list]) => list);
}
