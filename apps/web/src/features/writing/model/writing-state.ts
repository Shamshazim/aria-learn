import type { WritingResponse } from '@aria/shared';

/**
 * P4-07: write → one note → rewrite → be noticed. One state per step, so the screen shows
 * exactly one thing to do: write, read the note and try it, or hear what changed.
 *
 * The draft is kept from the moment it is sent: the rewrite starts from it, and Aria's note
 * sits above it, so the child changes their own words rather than starting again.
 */
export type WritingStep =
  | Readonly<{ kind: 'loading' }>
  | Readonly<{ kind: 'writing'; promptId: string; prompt: string }>
  | Readonly<{
      kind: 'note';
      prompt: string;
      writingId: string;
      draft: string;
      note: string;
      reason: string;
    }>
  | Readonly<{
      kind: 'rewriting';
      prompt: string;
      writingId: string;
      draft: string;
      note: string;
      reason: string;
    }>
  | Readonly<{
      kind: 'noticed';
      acknowledgement: string;
      again: boolean;
      writingId: string;
      draft: string;
      note: string;
      reason: string;
      prompt: string;
    }>
  | Readonly<{ kind: 'done'; acknowledgement: string }>
  | Readonly<{ kind: 'crisis'; say: string }>
  | Readonly<{ kind: 'unavailable' }>;

export type WritingState = Readonly<{
  step: WritingStep;
  /** A request is in flight; the send button waits for it. */
  sending: boolean;
  /** The writing was over the box's limit: said gently, nothing typed is lost. */
  tooLong: boolean;
}>;

export type WritingAction =
  | Readonly<{ kind: 'sending' }>
  | Readonly<{ kind: 'answered'; response: WritingResponse; sent?: string }>
  | Readonly<{ kind: 'too-long' }>
  | Readonly<{ kind: 'failed' }>
  | Readonly<{ kind: 'try-it' }>;

export const INITIAL_WRITING: WritingState = {
  step: { kind: 'loading' },
  sending: false,
  tooLong: false,
};

export function reduceWriting(state: WritingState, action: WritingAction): WritingState {
  switch (action.kind) {
    case 'sending':
      return { ...state, sending: true, tooLong: false };
    case 'too-long':
      return { ...state, sending: false, tooLong: true };
    case 'failed':
      return state.step.kind === 'loading'
        ? { step: { kind: 'unavailable' }, sending: false, tooLong: false }
        : { ...state, sending: false };
    case 'try-it':
      return tryIt(state);
    case 'answered':
      return {
        step: nextStep(state.step, action.response, action.sent ?? ''),
        sending: false,
        tooLong: false,
      };
  }
}

function tryIt(state: WritingState): WritingState {
  const step = state.step;
  if (step.kind !== 'note' && step.kind !== 'noticed') return state;
  return {
    ...state,
    step: {
      kind: 'rewriting',
      prompt: step.prompt,
      writingId: step.writingId,
      draft: step.draft,
      note: step.note,
      reason: step.reason,
    },
  };
}

function nextStep(step: WritingStep, response: WritingResponse, sent: string): WritingStep {
  switch (response.kind) {
    case 'prompt':
      return { kind: 'writing', promptId: response.promptId, prompt: response.prompt };
    case 'note':
      return {
        kind: 'note',
        prompt: step.kind === 'writing' ? step.prompt : '',
        writingId: response.writingId,
        draft: sent,
        note: response.note,
        reason: response.reason,
      };
    case 'crisis':
      return { kind: 'crisis', say: response.say };
    case 'acknowledged':
      if (response.next === 'retry' && step.kind === 'rewriting') {
        return { ...step, kind: 'noticed', acknowledgement: response.acknowledgement, again: true };
      }
      return { kind: 'done', acknowledgement: response.acknowledgement };
  }
}
