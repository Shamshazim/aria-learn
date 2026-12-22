import { writingResponseSchema, type WritingResponse } from '@aria/shared';

import { UnauthorizedError } from '@/errors';
import { studentWritingRequestSchema } from '@/schemas/writing.schema';
import type { WritingService } from '@/services/writing/writing.service';
import type { ApiResponse } from '@/types/http';

import type { Request, RequestHandler, Response } from 'express';

/** P4-07: `POST /student/writing`, one route for the prompt, the draft and the rewrite. */
export function createWritingController(deps: { writing: WritingService }): RequestHandler {
  return async (request: Request, response: Response<ApiResponse<WritingResponse>>) => {
    const studentId = request.studentId;
    if (studentId === undefined) throw new UnauthorizedError('no student on the request');
    const body = studentWritingRequestSchema.parse(request.validated?.body);
    const data = await respond(deps.writing, studentId, body);
    response.status(200).json({ data: writingResponseSchema.parse(data) });
  };
}

async function respond(
  writing: WritingService,
  studentId: string,
  body: ReturnType<typeof studentWritingRequestSchema.parse>,
): Promise<WritingResponse> {
  switch (body.phase) {
    case 'prompt':
      return { kind: 'prompt', ...(await writing.prompt(studentId, body.sessionId)) };
    case 'draft':
      return writing.draft(studentId, body);
    case 'revision':
      return writing.revision(studentId, body);
  }
}
