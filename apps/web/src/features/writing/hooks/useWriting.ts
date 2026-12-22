import { useCallback, useEffect, useReducer } from 'react';

import { ApiError } from '@/api/errors';
import type { WritingApi } from '@/features/writing/api/writing.api';
import {
  INITIAL_WRITING,
  reduceWriting,
  type WritingState,
} from '@/features/writing/model/writing-state';

/**
 * P4-07: the writing loop for one session. Asks for a prompt when it opens; sends the draft,
 * then the rewrite; a draft over the box's limit is kept on screen with a gentle word, never
 * cut short.
 */
export function useWriting(
  api: WritingApi,
  sessionId: string,
): Readonly<{
  state: WritingState;
  send(text: string): Promise<void>;
  tryIt(): void;
  restart(): void;
}> {
  const [state, dispatch] = useReducer(reduceWriting, INITIAL_WRITING);

  const start = useCallback(async () => {
    dispatch({ kind: 'sending' });
    try {
      dispatch({ kind: 'answered', response: await api.prompt(sessionId) });
    } catch {
      dispatch({ kind: 'failed' });
    }
  }, [api, sessionId]);

  useEffect(() => {
    void start();
  }, [start]);

  const send = useCallback(
    async (text: string) => {
      const step = state.step;
      if (step.kind !== 'writing' && step.kind !== 'rewriting') return;
      dispatch({ kind: 'sending' });
      try {
        const response =
          step.kind === 'writing'
            ? await api.draft(sessionId, step.promptId, text)
            : await api.revision(sessionId, step.writingId, text);
        dispatch({ kind: 'answered', response, sent: text });
      } catch (error) {
        dispatch(
          error instanceof ApiError && error.code === 'WRITING_TOO_LONG'
            ? { kind: 'too-long' }
            : { kind: 'failed' },
        );
      }
    },
    [api, sessionId, state.step],
  );

  return {
    state,
    send,
    tryIt: () => {
      dispatch({ kind: 'try-it' });
    },
    restart: () => {
      void start();
    },
  };
}
