import { describe, expect, it, vi } from 'vitest';

import { createTutorVoiceClient } from '@/api/tutor-client';

/** X-04: the voice turn carries the open turn's trace, so the API's spans join it. */
const TURN = {
  traceId: '4bf92f3577b34da6a3ce929d0e0e4736',
  spanId: '00f067aa0ba902b7',
  sampled: true,
};

function client(trace: () => typeof TURN | null) {
  const fetcher = vi
    .fn<typeof fetch>()
    .mockResolvedValue(new Response(JSON.stringify({ data: {} }), { status: 500 }));
  return {
    fetcher,
    tutor: createTutorVoiceClient({
      baseUrl: 'https://api.aria.test',
      token: 'w'.repeat(32),
      fetcher,
      trace,
    }),
  };
}

describe('the tutor voice client', () => {
  it('sends the open turn’s traceparent with the turn', async () => {
    const { fetcher, tutor } = client(() => TURN);

    await tutor.turn('session-1', {} as never).catch(() => undefined);

    const [, init] = fetcher.mock.calls[0] ?? [];
    expect(new Headers(init?.headers).get('traceparent')).toBe(
      '00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01',
    );
  });

  it('sends none between turns', async () => {
    const { fetcher, tutor } = client(() => null);

    await tutor.turn('session-1', {} as never).catch(() => undefined);

    const [, init] = fetcher.mock.calls[0] ?? [];
    expect(new Headers(init?.headers).has('traceparent')).toBe(false);
  });
});
