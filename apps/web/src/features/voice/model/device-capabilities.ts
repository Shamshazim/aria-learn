/**
 * X-03: what this device can do for voice, found out before anything is asked of the child.
 *
 * A five-year-old on an iPad, a school Chromebook with the microphone locked by policy, a
 * browser with no WebRTC at all: each of these used to reach the same "Voice is taking a
 * break" as a network blip, which promised a voice that was never coming. Each now has a name,
 * so the screen can say the true thing once and get on with taps and typing.
 */
export type MicrophonePermission = 'granted' | 'denied' | 'prompt' | 'unknown';

export type DeviceCapabilities = Readonly<{
  webrtc: boolean;
  getUserMedia: boolean;
  audioContext: boolean;
  /** Whether the browser says it honours the echo-cancellation constraint at all. */
  echoCancellation: boolean;
  microphone: MicrophonePermission;
}>;

/** Why voice cannot run on this device right now. Each one is a fallback screen, not a retry. */
export type VoiceBlocker = 'no-webrtc' | 'mic-denied' | 'no-microphone' | 'mic-busy';

/** The parts of `window` detection reads, so a test can describe a device without a browser. */
export type DeviceEnvironment = Readonly<{
  RTCPeerConnection?: unknown;
  AudioContext?: unknown;
  webkitAudioContext?: unknown;
  mediaDevices?:
    | Readonly<{
        getUserMedia?: unknown;
        getSupportedConstraints?: () => Readonly<{ echoCancellation?: boolean }>;
      }>
    | undefined;
  permissions?:
    | Readonly<{ query(descriptor: { name: string }): Promise<Readonly<{ state: string }>> }>
    | undefined;
}>;

export function browserEnvironment(): DeviceEnvironment {
  const scope = window as unknown as Record<string, unknown>;
  return {
    RTCPeerConnection: scope.RTCPeerConnection,
    AudioContext: scope.AudioContext,
    webkitAudioContext: scope.webkitAudioContext,
    // Absent outside a secure context, which is itself a reason voice cannot run.
    mediaDevices: navigator.mediaDevices,
    permissions: navigator.permissions,
  };
}

/** Everything that can be known without asking: no prompt is shown, no device is opened. */
export function supportsWebRtc(environment: DeviceEnvironment): boolean {
  return (
    typeof environment.RTCPeerConnection === 'function' &&
    typeof environment.mediaDevices?.getUserMedia === 'function'
  );
}

export async function detectDeviceCapabilities(
  environment: DeviceEnvironment = browserEnvironment(),
): Promise<DeviceCapabilities> {
  const media = environment.mediaDevices;
  return {
    webrtc: supportsWebRtc(environment),
    getUserMedia: typeof media?.getUserMedia === 'function',
    audioContext:
      typeof environment.AudioContext === 'function' ||
      typeof environment.webkitAudioContext === 'function',
    echoCancellation: media?.getSupportedConstraints?.().echoCancellation === true,
    microphone: await microphonePermission(environment),
  };
}

/**
 * The blocker, if there is one before connecting. A microphone still to be asked for is not
 * one: the browser asks when voice is turned on, and the answer is read then.
 */
export function blockerFor(capabilities: DeviceCapabilities): VoiceBlocker | null {
  if (!capabilities.webrtc) return 'no-webrtc';
  if (capabilities.microphone === 'denied') return 'mic-denied';
  return null;
}

/**
 * What a failed `getUserMedia` meant. Names, not messages: the messages differ per browser,
 * the names are the spec's. Anything unrecognised is `null` — an ordinary failure, not a
 * device that cannot do voice.
 */
export function blockerFromMicrophoneError(error: unknown): VoiceBlocker | null {
  const name = error instanceof Error || isNamed(error) ? error.name : '';
  switch (name) {
    case 'NotAllowedError':
    case 'SecurityError':
    case 'PermissionDeniedError':
      return 'mic-denied';
    case 'NotFoundError':
    case 'OverconstrainedError':
    case 'DevicesNotFoundError':
      return 'no-microphone';
    case 'NotReadableError':
    case 'TrackStartError':
      return 'mic-busy';
    default:
      return null;
  }
}

async function microphonePermission(environment: DeviceEnvironment): Promise<MicrophonePermission> {
  // Firefox and older Safari do not know the `microphone` name and reject the query; that is
  // "we cannot tell", never "denied".
  try {
    const status = await environment.permissions?.query({ name: 'microphone' });
    const state = status?.state;
    return state === 'granted' || state === 'denied' || state === 'prompt' ? state : 'unknown';
  } catch {
    return 'unknown';
  }
}

function isNamed(value: unknown): value is Readonly<{ name: string }> {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as { name?: unknown }).name === 'string'
  );
}
