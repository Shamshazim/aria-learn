import { z } from 'zod';

import { promptTextSchema, scrubbedContextSchema } from '@/ai/prompts/input.schema';
import { renderPrompt } from '@/ai/prompts/render/render';
import type {
  PromptDefinition,
  WritingNotePromptInput,
  WritingNotePromptOutput,
} from '@/ai/prompts/types';
import { WRITING_FOCUSES } from '@/services/writing/focus-names';

/**
 * P4-07, `master-plan.md` §6.2: "Not a grade. Not a list of every error. One specific
 * improvement, and a reason." The note goes through the writing gate (one thing, no grades)
 * and then the P0-18 gate; one failed note is regenerated, a second is replaced by the
 * reviewed note for its focus.
 */
const TEMPLATE = `A child wrote this in answer to a writing prompt. Give them exactly one specific
thing to improve, and one reason it helps.

Rules:
- One improvement only. Never a list, never two things.
- No grade, score, mark, number out of anything, stars, and never "good" or "bad".
- Name something in their writing, in words a {{band}}-band child understands.
- The note is one short sentence of advice. The reason is one short sentence.
{{focusRule}}
Allowed focuses: {{focuses}}

Learner context:
{{learnerContext}}

Writing prompt: {{prompt}}
The child's writing:
{{draft}}

Return JSON: {"focus": one allowed focus, "note": the one improvement, "reason": why it helps}.`;

const inputSchema: z.ZodType<WritingNotePromptInput> = z
  .object({
    context: scrubbedContextSchema,
    prompt: promptTextSchema,
    draft: promptTextSchema,
    band: z.enum(['middle', 'senior']),
    allowedFocuses: z.array(z.enum(WRITING_FOCUSES)).min(1),
    focus: z.enum(WRITING_FOCUSES).optional(),
  })
  .strict();

const outputSchema: z.ZodType<WritingNotePromptOutput> = z
  .object({
    focus: z.enum(WRITING_FOCUSES),
    note: z.string().trim().min(1).max(200),
    reason: z.string().trim().min(1).max(200),
  })
  .strict();

export const writingNotePrompt: PromptDefinition<'writing-note'> = {
  name: 'writing-note',
  version: '1.0.0',
  tier: 'TEACH',
  system:
    'You are Aria, a warm writing coach for children. You name one improvement and never judge. Give only the requested JSON.',
  inputSchema,
  render: (input) =>
    renderPrompt(TEMPLATE, input.context, {
      band: input.band,
      focusRule:
        input.focus === undefined
          ? '- Choose the one focus that would help this piece most.'
          : `- The focus is "${input.focus}". Write the note about that.`,
      focuses: input.allowedFocuses.join(', '),
      learnerContext: JSON.stringify(input.context.value),
      prompt: input.prompt,
      draft: input.draft,
    }),
  outputSchema,
  maxTokens: 200,
  jsonMode: true,
};
