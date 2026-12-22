import { z } from 'zod';

import { scrubbedContextSchema } from '@/ai/prompts/input.schema';
import { renderPrompt } from '@/ai/prompts/render/render';
import type { PassagePromptInput, PassagePromptOutput, PromptDefinition } from '@/ai/prompts/types';

/**
 * P4-03: a decodable passage for one child's taught set. The model will break the rule
 * (`master-plan.md` §6.1), which is why the P4-02 filter checks every word afterwards; this
 * prompt only makes passing likely. A retry lists the words that failed, so it can avoid them.
 */
const TEMPLATE = `Write a short story for a child who is learning to read. They can only read
words spelled with the letter patterns below, plus the sight words listed.

Letter patterns they know: {{graphemes}}
Single consonant letters are fine.
Sight words they know: {{sightWords}}
Feature this pattern in at least three words: {{target}} (for example: {{examples}})

Rules:
- Between {{minWords}} and {{maxWords}} words.
- Only words a child can sound out with the patterns above, or the sight words.
- No names of people or pets. No numerals; spell numbers out, only if they are decodable.
- No plurals, -ed or -ing endings unless an ending pattern is listed above.
- Plain sentences only: no lists, headings, quotation of other stories or Markdown.
{{avoid}}
Return JSON: {"text": the story}.`;

const word = z.string().min(1).max(32);

const inputSchema: z.ZodType<PassagePromptInput> = z
  .object({
    context: scrubbedContextSchema,
    graphemes: z.array(word).min(1).max(200),
    sightWords: z.array(word).max(200),
    target: z.strictObject({
      code: word,
      name: z.string().min(1).max(100),
      examples: z.array(word).min(1).max(10),
    }),
    minWords: z.number().int().min(1).max(200),
    maxWords: z.number().int().min(1).max(200),
    avoidWords: z.array(word).max(50).optional(),
  })
  .strict();

const outputSchema: z.ZodType<PassagePromptOutput> = z
  .object({ text: z.string().trim().min(1).max(1_000) })
  .strict();

export const passagePrompt: PromptDefinition<'passage'> = {
  name: 'passage',
  version: '1.0.0',
  tier: 'TEACH',
  system:
    'You write decodable reading passages for young children. Every word must be readable with the patterns given. Give only the requested JSON.',
  inputSchema,
  render: (input) =>
    renderPrompt(TEMPLATE, input.context, {
      graphemes: input.graphemes.join(' '),
      sightWords: input.sightWords.length === 0 ? '(none yet)' : input.sightWords.join(' '),
      target: `${input.target.code} — ${input.target.name}`,
      examples: input.target.examples.join(', '),
      minWords: String(input.minWords),
      maxWords: String(input.maxWords),
      avoid:
        input.avoidWords === undefined || input.avoidWords.length === 0
          ? ''
          : `- Your last story used words this child cannot read yet: ${input.avoidWords.join(', ')}. Do not use them.`,
    }),
  outputSchema,
  maxTokens: 300,
  jsonMode: true,
  // A shared cache serves the same passage to many children; variety is what a re-ask is for.
  temperature: 0.8,
};
