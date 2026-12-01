import { act, renderHook } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { useVoiceActions } from '@/features/voice/hooks/useVoiceActions';
import { INITIAL_VOICE_STATE, type VoiceState } from '@/features/voice/model/voice-state';

import type { Room } from 'livekit-client';

/**
 * X-03: the two ways turning voice on is refused, told apart. Sound refused waits for the
 * child's next tap; a microphone refused is a fact about the device and becomes the fallback.
 * A stand-in room, because the real one needs a LiveKit server.
 */
function fakeRoom(
  overrides: Readonly<{ startAudio?: () => Promise<void>; microphone?: () => Promise<void> }>,
) {
  return {
    state: 'disconnected',
    startAudio: vi.fn(overrides.startAudio ?? (() => Promise.resolve())),
    localParticipant: {
      setMicrophoneEnabled: vi.fn(overrides.microphone ?? (() => Promise.resolve())),
      getTrackPublication: () => undefined,
      publishData: vi.fn(() => Promise.resolve()),
    },
    remoteParticipants: new Map(),
  };
}

function render(room: ReturnType<typeof fakeRoom>) {
  return renderHook(() => {
    const [state, setState] = useState<VoiceState>({ ...INITIAL_VOICE_STATE, status: 'ready' });
    const actions = useVoiceActions({
      room: { current: room as unknown as Room },
      generation: { current: null },
      enabled: { current: false },
      acknowledgedSeq: { current: 0 },
      vad: { current: () => null, set: () => undefined },
      setState,
    });
    return { state, actions };
  });
}

describe('enable', () => {
  it('waits for the next tap when the browser will not start sound, and never says voice broke', async () => {
    let refuse = true;
    const room = fakeRoom({
      startAudio: () =>
        refuse ? Promise.reject(new DOMException('gesture', 'NotAllowedError')) : Promise.resolve(),
    });
    const { result } = render(room);

    await act(() => result.current.actions.enable());

    expect(result.current.state.status).toBe('ready');
    expect(room.localParticipant.setMicrophoneEnabled).not.toHaveBeenCalled();

    refuse = false;
    await act(async () => {
      document.dispatchEvent(new Event('pointerdown'));
      await vi.waitFor(() => {
        expect(room.startAudio).toHaveBeenCalledTimes(2);
      });
    });
    expect(room.localParticipant.setMicrophoneEnabled).toHaveBeenCalledTimes(1);
  });

  it('shows the fallback for a microphone the browser refused', async () => {
    const room = fakeRoom({
      microphone: () => Promise.reject(new DOMException('denied', 'NotAllowedError')),
    });
    const { result } = render(room);

    await act(() => result.current.actions.enable());

    expect(result.current.state).toMatchObject({ status: 'blocked', blocker: 'mic-denied' });
  });

  it('keeps an ordinary microphone failure on the ordinary path', async () => {
    const room = fakeRoom({ microphone: () => Promise.reject(new Error('timeout')) });
    const { result } = render(room);

    await act(() => result.current.actions.enable());

    expect(result.current.state).toMatchObject({ status: 'unavailable', blocker: null });
  });
});
