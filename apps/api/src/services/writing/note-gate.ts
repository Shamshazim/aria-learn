/**
 * P4-07: the two rules a writing note is held to before anything else judges it.
 *
 * One thing (`master-plan.md` §6.2: "Not a list of every error"): one sentence of advice, one
 * of reason, no list, no second instruction. And no verdict (§14, no grades): no letter grade,
 * score, mark, percentage, stars, or "good" and "bad". A note that breaks either is rejected
 * and regenerated once; after that the reviewed note for its focus is used.
 */
const LIST_MARKER = /(^|\n)\s*(?:[-*•]|\d+[.)])\s/;
const SECOND_INSTRUCTION = /;|\b(?:and also|also try|another thing|as well as that|plus)\b/i;
/** Verbs a note's advice starts with. Two sentences that each start with one are two notes. */
const IMPERATIVE =
  /^(?:try|add|use|change|start|put|make|write|check|give|show|split|swap|take|join|tell|think|fix|replace|remember|look)\b/i;

const GRADE_PATTERNS: readonly RegExp[] = [
  /\b[A-F][+-](?=\W|$)/,
  /\b(?:an?|the|got|get|earned|deserves?)\s+(?:an?\s+)?["']?[A-F][+-]?["']?(?=[\s.,!?]|$)(?!\s+[a-z])/,
  /\bgrad(?:e|es|ed|ing)\b/i,
  /\bscor(?:e|es|ed|ing)\b/i,
  /\b\d+\s*\/\s*\d+\b/,
  /\b\d+\s*(?:%|percent)/i,
  /\bpercent(?:age)?\b/i,
  /\bout of (?:\d+|ten|five|a hundred)\b/i,
  /\b(?:\d+|one|two|three|four|five)\s+stars?\b/i,
  /\bpoints?\b/i,
  /\b(?:full|top|high|low)\s+marks\b/i,
  /\bmarks?\s*[:=]/i,
  /\brat(?:e|ed|ing)\b/i,
  /\b(?:good|bad|badly|great|excellent|poor|perfect|terrible|awful|amazing|wrong|incorrect)\b/i,
  /\b(?:best|worst|worse)\b/i,
  /\b(?:pass|passed|fail|failed|failing)\b/i,
  /\blevel\s+\d+\b/i,
];

export type NoteFailure = 'not_one_thing' | 'grades';

export function noteFailures(note: string, reason: string): readonly NoteFailure[] {
  const failures: NoteFailure[] = [];
  if (!isOneThing(note, reason)) failures.push('not_one_thing');
  if (gradeTokens(`${note} ${reason}`).length > 0) failures.push('grades');
  return failures;
}

/** Every grade-like token in `text`, for the gate and for its test. */
export function gradeTokens(text: string): readonly string[] {
  return GRADE_PATTERNS.flatMap((pattern) => text.match(pattern)?.[0] ?? []);
}

function isOneThing(note: string, reason: string): boolean {
  if (LIST_MARKER.test(note) || LIST_MARKER.test(reason)) return false;
  if (SECOND_INSTRUCTION.test(note)) return false;
  const sentences = sentencesOf(note);
  if (sentences.length !== 1 || sentencesOf(reason).length !== 1) return false;
  return sentences.filter((sentence) => IMPERATIVE.test(sentence)).length <= 1;
}

function sentencesOf(text: string): readonly string[] {
  return text
    .split(/(?<=[.!?])\s+/)
    .map((sentence) => sentence.trim())
    .filter((sentence) => sentence.length > 0);
}
