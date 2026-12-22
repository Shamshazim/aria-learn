/** P4-07: the writing coach's words. No grades anywhere, including in the chrome around them. */
export const WRITING_COPY = {
  heading: 'Writing with Aria',
  loading: 'Getting your writing idea…',
  unavailable: 'Writing is not ready right now. You can keep going with the lesson.',
  send: 'Send to Aria',
  sendRewrite: 'Send my new version',
  sending: 'Sending…',
  hear: 'Hear it',
  noteHeading: 'One idea from Aria',
  why: 'Why it helps:',
  tryIt: 'Try it',
  tryAgain: 'Try it again',
  yourWriting: 'What you wrote',
  tooLong: 'That is a lot of writing! Try a shorter version. Every word you typed is still here.',
  writeMore: 'Write another one',
} as const;

/** `master-plan.md` §5: a middle-band box is short, a senior workpad longer (the API agrees). */
export const WRITING_LIMITS = { middle: 400, senior: 2000 } as const;
