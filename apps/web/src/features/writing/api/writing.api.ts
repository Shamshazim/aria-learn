import { writingResponseSchema, type WritingResponse } from '@aria/shared';

import type { ApiClient } from '@/api/client';

/**
 * P4-07: the writing coach's one route. Each call carries its own idempotency key, so a tap
 * that lands twice is one draft, one note.
 */
export type WritingApi = Readonly<{
  prompt(sessionId: string): Promise<WritingResponse>;
  draft(sessionId: string, promptId: string, text: string): Promise<WritingResponse>;
  revision(sessionId: string, writingId: string, text: string): Promise<WritingResponse>;
}>;

const PATH = '/api/v1/student/writing';

export function createWritingApi(client: ApiClient): WritingApi {
  return {
    prompt: (sessionId) => client.post(PATH, { phase: 'prompt', sessionId }, writingResponseSchema),
    draft: (sessionId, promptId, text) =>
      client.post(PATH, { phase: 'draft', sessionId, promptId, text }, writingResponseSchema),
    revision: (sessionId, writingId, text) =>
      client.post(PATH, { phase: 'revision', sessionId, writingId, text }, writingResponseSchema),
  };
}
