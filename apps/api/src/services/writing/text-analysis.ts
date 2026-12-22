/**
 * P4-07: what a piece of writing is made of, measured deterministically. The focus detectors
 * and the change detector both read this, so "every sentence starts with the same word" means
 * the same thing when Aria picks the note and when she notices the rewrite.
 */
export type WritingAnalysis = Readonly<{
  sentences: readonly string[];
  words: readonly string[];
  /** Sentences that end with . ! or ? (a final quote mark after it still counts). */
  endedSentences: number;
  /** Sentences whose first letter is lower case. */
  lowercaseStarts: number;
  /** How many different words the sentences start with. */
  distinctStarters: number;
  longestSentenceWords: number;
  /** The most-used word that is not a small joining word, and how often. */
  mostRepeated: Readonly<{ word: string; count: number }> | null;
  linkingWords: number;
  feelingWords: number;
  paragraphs: number;
  hasQuotes: boolean;
}>;

const LINKING = new Set([
  'because',
  'then',
  'so',
  'next',
  'after',
  'but',
  'first',
  'finally',
  'when',
  'later',
]);
const FEELINGS = new Set([
  'happy',
  'sad',
  'scared',
  'angry',
  'excited',
  'proud',
  'worried',
  'surprised',
  'nervous',
  'glad',
  'upset',
  'lonely',
  'calm',
  'afraid',
  'felt',
  'feel',
  'feels',
]);
/** Words every sentence needs; repeating them is not what a "repeated word" note is about. */
const SMALL = new Set([
  'the',
  'a',
  'an',
  'and',
  'i',
  'it',
  'is',
  'was',
  'to',
  'of',
  'in',
  'on',
  'my',
  'he',
  'she',
  'we',
  'they',
  'you',
  'at',
  'with',
  'for',
  'had',
  'have',
  'that',
  'this',
  'are',
  'be',
  'me',
  'his',
  'her',
  'there',
  'then',
  'so',
  'but',
  'when',
  'because',
  'up',
  'went',
  'got',
]);

export function analyseWriting(text: string): WritingAnalysis {
  const sentences = splitSentences(text);
  const words = wordsOf(text);
  const starters = sentences.map((sentence) => wordsOf(sentence)[0] ?? '');
  return {
    sentences,
    words,
    endedSentences: sentences.filter((sentence) => /[.!?]["'”’)]*$/.test(sentence)).length,
    lowercaseStarts: sentences.filter((sentence) => /^["'“‘(]*[a-z]/.test(sentence)).length,
    distinctStarters: new Set(starters.filter((word) => word !== '')).size,
    longestSentenceWords: Math.max(0, ...sentences.map((sentence) => wordsOf(sentence).length)),
    mostRepeated: mostRepeated(words),
    linkingWords: words.filter((word) => LINKING.has(word)).length,
    feelingWords: words.filter((word) => FEELINGS.has(word)).length,
    paragraphs: text.split(/\n\s*\n/).filter((block) => block.trim() !== '').length,
    hasQuotes: /["“”]/.test(text),
  };
}

/** Sentences end at . ! ? (with any closing quote) or a line break; empty pieces are dropped. */
function splitSentences(text: string): readonly string[] {
  return text
    .split(/(?<=[.!?]["'”’)]*)\s+|\n+/)
    .map((sentence) => sentence.trim())
    .filter((sentence) => /[a-z]/i.test(sentence));
}

export function wordsOf(text: string): readonly string[] {
  return text.toLowerCase().match(/[a-z]+(?:'[a-z]+)?/g) ?? [];
}

function mostRepeated(words: readonly string[]): WritingAnalysis['mostRepeated'] {
  const counts = new Map<string, number>();
  for (const word of words) {
    if (!SMALL.has(word)) counts.set(word, (counts.get(word) ?? 0) + 1);
  }
  let best: { word: string; count: number } | null = null;
  for (const [word, count] of counts) {
    if (best === null || count > best.count) best = { word, count };
  }
  return best;
}
