# Supported devices (X-03)

Which devices Aria supports, what each must do, and how each is checked. A device that cannot do
voice is still supported: it gets the device fallback and works by tapping and typing.

**How to read the "Checked by" column**

- **Automated:** a Playwright project in `apps/web/playwright.config.ts`. It runs the specs in
  `apps/web/e2e/devices/` on every e2e run.
- **Manual:** [`apps/web/e2e/manual/voice-device-script.md`](../../apps/web/e2e/manual/voice-device-script.md),
  run on the real device with its results recorded in the PR.
- The automated projects are browser engines with a device's screen, touch and user agent. They
  have no real microphone, speaker, echo canceller or autoplay policy. Those exist only on the
  hardware, so every Tier 1 row also needs the manual run.

## Tier 1: must pass every release

| Device             | Browser       | Automated project                          | Voice expected                                          |
| ------------------ | ------------- | ------------------------------------------ | ------------------------------------------------------- |
| iPad, current iOS  | Safari        | `ipad-webkit` (WebKit, iPad gen 7)         | Full voice                                              |
| iPad, previous iOS | Safari        | `ipad-webkit`                              | Full voice                                              |
| Chromebook         | Chrome        | `chromebook` (Chromium, 1366×768, touch)   | Full voice, or the fallback where policy blocks the mic |
| Android tablet     | Chrome        | `android-tablet` (Chromium, Galaxy Tab S4) | Full voice                                              |
| Mac                | Safari        | none (manual only)                         | Full voice                                              |
| Windows            | Chrome / Edge | `chromebook` covers the engine             | Full voice                                              |

## Tier 2: must degrade to taps and typing cleanly

| Device          | Browser          | Expected                                                                                                                                                   |
| --------------- | ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Desktop         | Firefox          | Voice where WebRTC works. Permission state reads as `unknown` (Firefox has no `microphone` permission query), so the browser asks when voice is turned on. |
| Android         | Samsung Internet | Voice where WebRTC works, otherwise the `no-webrtc` fallback                                                                                               |
| iPad, older iOS | Safari           | The `no-webrtc` fallback if WebRTC or `getUserMedia` is missing                                                                                            |

## What each device must do

| Behaviour                 | Expected                                                                                                                                                                              | Automated check                                                                     |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| **Autoplay**              | When sound is blocked until a gesture, the session continues on screen and the child's next tap or key press turns voice on. The child is never asked to "tap Aria".                  | `useVoiceActions.test.tsx` (stand-in room). The real browser needs LiveKit: manual. |
| **Microphone permission** | If the mic was already refused, the fallback shows, with the next step for a grown-up (site settings, or the school's administrator). If the mic was refused at the prompt, the same. | `devices/voice-fallback.spec.ts`, `useVoiceActions.test.tsx`                        |
| **No WebRTC**             | The fallback shows, and no voice room is ever requested.                                                                                                                              | `devices/voice-fallback.spec.ts`                                                    |
| **No consent**            | "A parent needs to turn on voice". This is not the device fallback.                                                                                                                   | `devices/voice-fallback.spec.ts`                                                    |
| **Echo cancellation**     | Requested on every microphone. Measured on the hardware: false barge-ins from Aria's own voice.                                                                                       | manual                                                                              |
| **Barge-in silence**      | p95 < 250 ms from the child speaking to Aria silent.                                                                                                                                  | manual (needs LiveKit and a worker)                                                 |
| **Captions**              | Every spoken move is captioned, and announced through a polite live region.                                                                                                           | existing `VoiceControls` captions; manual with a screen reader                      |
| **Orientation**           | Turning the device keeps the question and the session.                                                                                                                                | `devices/voice-fallback.spec.ts`                                                    |
| **Tap targets**           | At least 48 CSS px in the early band and 44 elsewhere.                                                                                                                                | `a11y/band-screens.spec.ts`                                                         |
| **Zoom 200% / 320 px**    | No sideways scroll, no clipped control, and the fallback covers no control.                                                                                                           | `a11y/band-screens.spec.ts`                                                         |
| **Reduced motion**        | Nothing animates or transitions.                                                                                                                                                      | `a11y/band-screens.spec.ts`                                                         |
| **WCAG 2.2 AA**           | Zero serious or critical axe violations on all twelve band screens.                                                                                                                   | `a11y/band-screens.spec.ts`                                                         |

## The fallback reasons

These are in `apps/web/src/features/voice/model/device-capabilities.ts`.

| Blocker         | Detected from                                                                                    | Grown-up's next step                                              |
| --------------- | ------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------- |
| `no-webrtc`     | No `RTCPeerConnection`, or no `getUserMedia` (e.g. an insecure page)                             | Use a recent Safari, Chrome or Edge                               |
| `mic-denied`    | The permission query says `denied`, or `getUserMedia` throws `NotAllowedError` / `SecurityError` | Allow the mic in site settings, or ask the school's administrator |
| `no-microphone` | `NotFoundError` / `OverconstrainedError`                                                         | Connect a microphone                                              |
| `mic-busy`      | `NotReadableError`                                                                               | Close the other app, then reload                                  |
