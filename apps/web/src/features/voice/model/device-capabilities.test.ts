import { describe, expect, it, vi } from 'vitest';

import {
  blockerFor,
  blockerFromMicrophoneError,
  detectDeviceCapabilities,
  type DeviceEnvironment,
} from '@/features/voice/model/device-capabilities';

/** A device that can do everything, with the microphone permission `state`. */
function device(state: string | Error = 'prompt'): DeviceEnvironment {
  return {
    RTCPeerConnection: vi.fn(),
    AudioContext: vi.fn(),
    mediaDevices: {
      getUserMedia: () => Promise.resolve(),
      getSupportedConstraints: () => ({ echoCancellation: true }),
    },
    permissions: {
      query: () => (state instanceof Error ? Promise.reject(state) : Promise.resolve({ state })),
    },
  };
}

describe('detectDeviceCapabilities', () => {
  it('reads a capable device without asking for anything', async () => {
    await expect(detectDeviceCapabilities(device())).resolves.toEqual({
      webrtc: true,
      getUserMedia: true,
      audioContext: true,
      echoCancellation: true,
      microphone: 'prompt',
    });
  });

  it('has no WebRTC without a peer connection, or without getUserMedia (an insecure page)', async () => {
    const noPeer = await detectDeviceCapabilities({ ...device(), RTCPeerConnection: undefined });
    const noMedia = await detectDeviceCapabilities({ ...device(), mediaDevices: undefined });

    expect(noPeer.webrtc).toBe(false);
    expect(noMedia).toMatchObject({ webrtc: false, getUserMedia: false, echoCancellation: false });
  });

  it('accepts the prefixed AudioContext older Safari has', async () => {
    const caps = await detectDeviceCapabilities({
      ...device(),
      AudioContext: undefined,
      webkitAudioContext: vi.fn(),
    });

    expect(caps.audioContext).toBe(true);
  });

  it('reads a permission query it cannot make as unknown, never as denied', async () => {
    const rejected = await detectDeviceCapabilities(device(new TypeError('microphone')));
    const missing = await detectDeviceCapabilities({ ...device(), permissions: undefined });
    const odd = await detectDeviceCapabilities(device('something-new'));

    expect([rejected.microphone, missing.microphone, odd.microphone]).toEqual([
      'unknown',
      'unknown',
      'unknown',
    ]);
  });
});

describe('blockerFor', () => {
  it('blocks a device with no WebRTC first, whatever the microphone says', async () => {
    const caps = await detectDeviceCapabilities({
      ...device('denied'),
      RTCPeerConnection: undefined,
    });

    expect(blockerFor(caps)).toBe('no-webrtc');
  });

  it('blocks a microphone already refused, and nothing still to be asked', async () => {
    expect(blockerFor(await detectDeviceCapabilities(device('denied')))).toBe('mic-denied');
    expect(blockerFor(await detectDeviceCapabilities(device('prompt')))).toBeNull();
    expect(blockerFor(await detectDeviceCapabilities(device('granted')))).toBeNull();
  });
});

describe('blockerFromMicrophoneError', () => {
  it.each([
    ['NotAllowedError', 'mic-denied'],
    ['SecurityError', 'mic-denied'],
    ['NotFoundError', 'no-microphone'],
    ['OverconstrainedError', 'no-microphone'],
    ['NotReadableError', 'mic-busy'],
  ] as const)('reads %s as %s', (name, blocker) => {
    expect(blockerFromMicrophoneError(new DOMException('any words', name))).toBe(blocker);
  });

  it('leaves an ordinary failure to the ordinary path', () => {
    expect(blockerFromMicrophoneError(new Error('network'))).toBeNull();
    expect(blockerFromMicrophoneError('not an error')).toBeNull();
  });
});
