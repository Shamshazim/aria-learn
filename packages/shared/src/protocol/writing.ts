import { z } from 'zod';

/**
 * The writing coach (P4-07, `master-plan.md` §6.2): write → one note → rewrite → be noticed.
 *
 * One route, three steps. `prompt` asks what to write about (the rung is chosen from skill
 * state, never asked); `draft` sends the writing and gets back exactly one note and one
 * reason; `revision` sends the rewrite and gets back what Aria noticed. The text is sent as
 * the child typed it — stored raw, shown as plain text — and the server never trims it.
 */
const childText = z
  .string()
  .max(4_000)
  .refine((text) => text.trim().length > 0, 'Writing cannot be empty');
const sessionId = z.uuid();

export const writingRequestSchema = z.discriminatedUnion('phase', [
  z.strictObject({ phase: z.literal('prompt'), sessionId }),
  z.strictObject({
    phase: z.literal('draft'),
    sessionId,
    promptId: z.string().min(1).max(64),
    text: childText,
  }),
  z.strictObject({ phase: z.literal('revision'), sessionId, writingId: z.uuid(), text: childText }),
]);

const shortText = z.string().min(1).max(500);

export const writingResponseSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('prompt'),
    promptId: z.string().min(1).max(64),
    prompt: shortText,
    skillCode: z.string().min(1).max(32),
  }),
  z.strictObject({
    kind: z.literal('note'),
    writingId: z.uuid(),
    focus: z.string().min(1).max(32),
    note: shortText,
    reason: shortText,
  }),
  /** The writing set off the crisis check: no note, the fixed response instead (P1-13). */
  z.strictObject({ kind: z.literal('crisis'), writingId: z.uuid(), say: shortText }),
  z.strictObject({
    kind: z.literal('acknowledged'),
    writingId: z.uuid(),
    acknowledgement: shortText,
    noticedChange: z.boolean(),
    /** `retry`: offer the one thing once more; `switch`: move on; `done`: the loop is closed. */
    next: z.enum(['done', 'retry', 'switch']),
  }),
]);

export type WritingRequest = z.infer<typeof writingRequestSchema>;
export type WritingResponse = z.infer<typeof writingResponseSchema>;
