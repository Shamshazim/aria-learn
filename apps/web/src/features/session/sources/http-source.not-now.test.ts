import { describe, expect, it, vi } from 'vitest';

import { PROTOCOL_VERSION, tutorInputEventSchema } from '@aria/shared';

import { ApiError } from '@/api/errors';
import type { SessionApi } from '@/features/session/api/session.api';
import { ContentUnavailableError } from '@/features/session/model/tutor-source';
import { createHttpTutorSource } from '@/features/session/sources/http-source';

/**
 * X-02: a family whose plan does not cover a new session. The API answers 402 to the class
 * pick; the child is told "not now", calmly — not that the internet broke, and never a price.
 */
const unused = () => Promise.reject(new Error('not used'));

const api: SessionApi = {
  current: vi.fn(() => Promise.resolve(null)),
  create: vi.fn(() => Promise.reject(new ApiError('http', 'PAYMENT_REQUIRED', 402))),
  turn: unused,
  turnStream: async function* () {
    yield* [];
    await unused();
  },
  engagement: unused,
  end: unused,
  realtime: unused,
};

describe('a class pick the family’s plan does not cover', () => {
  it('is "not now", not content that is unavailable for a reason the child should fix', async () => {
    const source = createHttpTutorSource({
      api,
      grade: '4',
      subject: 'math',
      fromRecommendation: false,
    });
    const chosen = tutorInputEventSchema.parse({
      id: 'event-chosen',
      at: '2026-12-01T10:00:00.000Z',
      protocolVersion: PROTOCOL_VERSION,
      kind: 'SUBJECT_CHOSEN',
      subjectId: 'math',
      grade: '4',
      fromRecommendation: false,
    });

    const failure = (async () => {
      for await (const _move of source.send(chosen)) {
        // A refused class pick yields nothing.
      }
    })();

    await expect(failure).rejects.toBeInstanceOf(ContentUnavailableError);
    await expect(failure).rejects.toMatchObject({ reason: 'not_now' });
  });
});
