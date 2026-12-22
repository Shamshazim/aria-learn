import type { WritingFocus } from '@/types/writing';

import { focusById } from './focus-taxonomy';
import { analyseWriting, wordsOf } from './text-analysis';

/**
 * P4-07: what the rewrite actually changed, and what Aria says about it. Deterministic on
 * purpose: the acknowledgement must name the real change ("Two of your sentences start
 * differently now"), so it is counted here, never guessed by a model.
 *
 * `next` is what the session does: `retry` offers the one thing once more after a rewrite that
 * changed nothing; `switch` moves on after a second; `done` closes the loop, with no second
 * note this session whether or not the focus improved.
 */
export type ChangeNoticed = Readonly<{
  acknowledgement: string;
  noticedChange: boolean;
  next: 'done' | 'retry' | 'switch';
}>;

export function noticeChange(
  input: Readonly<{ focus: WritingFocus; draft: string; revision: string; attempts: number }>,
): ChangeNoticed {
  if (same(input.draft, input.revision)) {
    return input.attempts === 0
      ? {
          acknowledgement: 'You kept it the same. Want to try the one thing?',
          noticedChange: false,
          next: 'retry',
        }
      : {
          acknowledgement: 'Thank you for having another look. Let us try something new.',
          noticedChange: false,
          next: 'switch',
        };
  }
  const focus = focusById(input.focus);
  const before = analyseWriting(input.draft);
  const after = analyseWriting(input.revision);
  if (focus.measure !== undefined && focus.improved !== undefined) {
    if (focus.measure(after) > focus.measure(before)) {
      return { acknowledgement: focus.improved(before, after), noticedChange: true, next: 'done' };
    }
    return {
      acknowledgement: attempted(input.draft, input.revision),
      noticedChange: false,
      next: 'done',
    };
  }
  return regionChange(input.focus, before.sentences, after.sentences, input);
}

/** The focuses with no number to count: did the part the note was about change? */
function regionChange(
  focus: WritingFocus,
  before: readonly string[],
  after: readonly string[],
  input: Readonly<{ draft: string; revision: string }>,
): ChangeNoticed {
  if (focus === 'beginning' && before[0] !== after[0]) {
    return {
      acknowledgement: 'You changed how your writing starts.',
      noticedChange: true,
      next: 'done',
    };
  }
  if (focus === 'ending' && before.at(-1) !== after.at(-1)) {
    return {
      acknowledgement: 'You changed how your writing ends.',
      noticedChange: true,
      next: 'done',
    };
  }
  const changed = changedWords(input.draft, input.revision);
  const noticed = focus !== 'beginning' && focus !== 'ending' && changed > 0;
  return {
    acknowledgement: noticed
      ? countWords(changed, 'You changed')
      : attempted(input.draft, input.revision),
    noticedChange: noticed,
    next: 'done',
  };
}

/** Effort, named by what moved — never a verdict on whether it worked. */
function attempted(draft: string, revision: string): string {
  return `${countWords(changedWords(draft, revision), 'You changed')} Thank you for trying it.`;
}

function countWords(count: number, lead: string): string {
  return count === 1 ? `${lead} one word.` : `${lead} ${String(count)} words.`;
}

/** Words in the rewrite that were not in the draft, counted with repeats. */
function changedWords(draft: string, revision: string): number {
  const remaining = new Map<string, number>();
  for (const word of wordsOf(draft)) remaining.set(word, (remaining.get(word) ?? 0) + 1);
  let changed = 0;
  for (const word of wordsOf(revision)) {
    const left = remaining.get(word) ?? 0;
    if (left > 0) remaining.set(word, left - 1);
    else changed += 1;
  }
  return Math.max(changed, 1);
}

function same(draft: string, revision: string): boolean {
  return draft.trim().replace(/\s+/g, ' ') === revision.trim().replace(/\s+/g, ' ');
}
