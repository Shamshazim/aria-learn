import { AgentSessionEventTypes } from '@livekit/agents';
import { describe, expect, it, vi } from 'vitest';

import { voiceWorkerStateSchema } from '@aria/shared';

import { bindHearing, hearingState } from './hearing';

describe('what the screen hears while the child talks (P4-08)', () => {
  it('sends every non-empty draft and the final, trimmed and bounded', () => {
    expect(hearingState({ transcript: ' the cat ', isFinal: false })).toEqual({
      kind: 'HEARING',
      text: 'the cat',
    });
    expect(hearingState({ transcript: 'the cat sat', isFinal: true })).toEqual({
      kind: 'HEARING',
      text: 'the cat sat',
    });
    expect(hearingState({ transcript: '   ', isFinal: false })).toBeNull();
    const long = hearingState({ transcript: 'a '.repeat(2_000), isFinal: false });
    expect(voiceWorkerStateSchema.safeParse(long).success).toBe(true);
  });

  it('publishes drafts lossily on the voice-state topic', () => {
    let listener: ((event: { transcript: string; isFinal: boolean }) => void) | undefined;
    const session = {
      on: vi.fn((name: AgentSessionEventTypes, handler: typeof listener) => {
        if (name === AgentSessionEventTypes.UserInputTranscribed) listener = handler;
      }),
    };
    const publishData = vi.fn(() => Promise.resolve());
    bindHearing(session as never, { publishData });
    listener?.({ transcript: 'the cat', isFinal: false });
    listener?.({ transcript: '', isFinal: false });
    expect(publishData).toHaveBeenCalledTimes(1);
    const [payload, options] = publishData.mock.calls[0] as unknown as [
      Uint8Array,
      { reliable: boolean; topic: string },
    ];
    expect(JSON.parse(new TextDecoder().decode(payload))).toEqual({
      kind: 'HEARING',
      text: 'the cat',
    });
    expect(options).toEqual({ reliable: false, topic: 'aria.voice-state' });
  });
});
