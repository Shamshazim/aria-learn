import type { VoiceBlocker } from '@/features/voice/model/device-capabilities';

/**
 * X-03: the one calm screen for "this device cannot do voice right now".
 *
 * Two voices on purpose. The first line is for the child and says only that taps and typing
 * work; nothing in it asks them to fix anything or to tap Aria. The second is for whichever
 * grown-up looks over, in their words, because a blocked microphone on a school Chromebook is
 * something only an adult (or the school's administrator) can change.
 */
const FOR_A_GROWN_UP: Readonly<Record<VoiceBlocker, string>> = {
  'no-webrtc':
    'This browser cannot do live voice. A recent Safari, Chrome or Edge can; everything else works here as it is.',
  'mic-denied':
    'The microphone is blocked for this site. Allow it in the browser’s site settings. On a school-managed device, the school’s administrator may need to allow it.',
  'no-microphone':
    'No microphone was found. Connect one, or use a device with a built-in microphone.',
  'mic-busy': 'Another app is using the microphone. Close that app, then reload this page.',
};

export function DeviceFallback(props: { blocker: VoiceBlocker }): React.JSX.Element {
  return (
    <aside
      aria-labelledby="device-fallback-title"
      className="voice-controls voice-controls--notice device-fallback"
      data-blocker={props.blocker}
      role="status"
    >
      <p className="device-fallback__child" id="device-fallback-title">
        Voice is off on this device. Taps and typing work just the same.
      </p>
      <p className="device-fallback__adult">
        <span className="device-fallback__label">For a grown-up:</span>{' '}
        {FOR_A_GROWN_UP[props.blocker]}
      </p>
    </aside>
  );
}
