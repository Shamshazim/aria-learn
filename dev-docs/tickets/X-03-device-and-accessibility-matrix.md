# X-03 — Device and accessibility matrix

| | |
|---|---|
| **Phase** | Cross-cutting (must pass before Phase 2H exit) |
| **Track** | Frontend |
| **Depends on** | P2-06, P2-07, P2-08, P0-07 |
| **Blocks** | P2H-14, P4-08 |
| **Parallel-safe with** | all Backend tickets |
| **Size** | M |

## Status

**Part 1 done, 2026-12-01,** on `feat/X-03-device-a11y-matrix`, pending review. It is stacked
on P3-08-F2 (#49). Everything that a browser on this machine can check is built and passing.
What needs real hardware, or a voice room (LiveKit plus the worker), is written down to be run,
not claimed.

**Built:**

- **Device capabilities and the fallback.**
  - `features/voice/model/device-capabilities.ts` detects WebRTC, `getUserMedia`,
    `AudioContext`, echo-cancellation support and the microphone permission, without prompting.
    It names four blockers.
  - `components/DeviceFallback.tsx` is the one calm notice. It has a line for the child (taps
    and typing work) and a line for a grown-up with the next step. It has no button and never
    says "tap Aria".
  - The voice hook checks for a blocker before asking for a room, so no-WebRTC never requests
    one, and reads a refused `getUserMedia` as a blocker.
  - "Talk to Aria" gets a sixth reason, `blocked`, in each band's register.
- **Two bugs fixed.**
  - When a browser refused to start sound, turning voice on fell into the same catch as a
    network failure. The child saw "Voice is taking a break" for the rest of the session. Now
    the session carries on, on screen, and the child's next tap or key press starts the sound
    (`model/audio-unlock.ts`).
  - A refused microphone said the same "taking a break". It is now the `mic-denied` fallback.
  - The VAD's `AudioContext` is also resumed when an iOS tab comes back to the foreground. Where
    the browser still refuses, the next tap resumes it.
- **Tap targets** (`styles/targets.css`): 44 CSS px everywhere and 48 in the early band. Eight
  controls failed before: the brand link (34 px tall), "Classes" (19), "End session" (34–38) and
  "Pick another class" in the early band (42–46).
- **320 px**: the senior top bar was 356 px wide, so it pushed "Classes" off screen. Below
  480 px it now wraps. The fallback sits in the page rather than over it. At 320 px, a floating
  bar covered the answer buttons.
- **Playwright**:
  - three device projects (`ipad-webkit`, `chromebook`, `android-tablet`), which run
    `e2e/devices/`;
  - `e2e/a11y/band-screens.spec.ts` on the twelve band screens (first question, wrong answer,
    end card and device fallback, per band), covering axe WCAG 2.2 AA serious and critical,
    tap target size, reduced motion, 320 px reflow, and a fallback that covers no control.
- **The e2e server is hermetic.** `ARIA_API_PROXY` sends Vite's `/api` forwarding to a closed
  port during tests, so a developer's running API can no longer answer a call a test forgot to
  intercept. `E2E_PORT` moves the server off 4173 when something else holds that port.
- **Docs**: `dev-docs/qa/device-matrix.md` and `apps/web/e2e/manual/voice-device-script.md`.

**Not done, and why:**

- **The arrival → speech → interrupt → answer device run with a fake stream.** It needs a
  LiveKit server and the voice worker in the test environment, and neither exists here. The
  autoplay path is covered by a unit test on a stand-in room. The full run belongs with X-01's
  staging environment.
- **The manual script on real Tier 1 hardware, and barge-in p95 under 250 ms on each device.**
  These need the devices and a deployed voice stack.
- **The stop button as the first tab stop while Aria speaks.** It is not built: it only matters
  in a live voice session, which the browser suite cannot reach yet.
- **CPU-throttled VAD (`vad_dropped`) and the Bluetooth push-to-talk fallback.** Neither is
  built. Both need a live room to be worth anything. The manual script measures Bluetooth false
  interruptions first, so the fallback is built only if they happen.
- **The visual baseline.** It fails all 20 snapshots on `main`, independent of this change, so
  it was not re-recorded here (README: never update to hide a failure). Filed as
  [X-03-F1](X-03-F1-stale-visual-baseline.md). This PR's visual changes are larger top-bar
  links, the "Pick another class" button in the early band, the narrow top bar and the fallback
  notice. They were checked by eye from screenshots.
- **One existing browser spec also fails on `main`.** `phase1-session` early/tablet: "End
  session" is never clickable. It fails the same way at `ec363bc` with none of this branch, and
  is recorded in X-03-F1. The rest of the browser suite passes: 185 tests.

## Why

A five-year-old uses an iPad in Safari, a third-grader a school Chromebook, a family a
cheap Android tablet. Each has different autoplay, microphone, WebRTC and echo-cancellation
behaviour, and `master-plan.md` §4.7 makes every one of those a product feature, not
onboarding cleanup. The visual baseline (P0-07) runs on desktop Chromium only. A voice
tutor that works in the developer's browser and not on the child's tablet has not shipped.

## Scope

### Build
A supported-device matrix, per-device automated checks where a real browser can be driven,
a manual test script for the rest, accessibility conformance (WCAG 2.2 AA for the middle
and senior bands; the early band is voice-first and is judged by its own checklist), and
fixes for every failure found.

### Do not build
No native apps. No support for browsers that cannot do WebRTC + getUserMedia (they get the
text/tap fallback from P2-07 and a plain sentence). No camera use of any kind.

## Design

```
dev-docs/qa/device-matrix.md
  Tier 1 (must pass every release): iPad Safari (current and previous iOS), Chromebook
    Chrome, Android tablet Chrome, macOS Safari, Windows Chrome/Edge.
  Tier 2 (must degrade to text/tap cleanly): Firefox desktop, Samsung Internet, older
    iOS Safari.
  Per device: autoplay outcome, mic permission flow, echo cancellation, barge-in silence
    p95, captions, orientation, tap target size, zoom 200%.
apps/web/e2e/
  devices/*.spec.ts           Playwright device descriptors for WebKit/iPad, Chromium/
                              Chromebook, Android; runs the arrival → speak → interrupt →
                              answer path with a fake media stream
  a11y/*.spec.ts              axe-core on every band's four screens; contrast, names,
                              focus order, reduced motion
  manual/voice-device-script.md  the human checklist (real mic, real speaker, a child-height
                              table) with a results table per device
apps/web/src/features/voice/
  hooks/useDeviceCapabilities.ts   feature detection: getUserMedia, AudioContext resume,
                              autoplay probe (P2-08), echoCancellation constraint support,
                              orientation lock; exposes a typed capability set
  components/DeviceFallback.tsx    the one calm screen for "this device cannot do voice
                              right now" that offers text/tap
apps/web/src/styles/
  targets.css                 minimum 48×48 CSS px tap targets in early band, 44 in others;
                              `prefers-reduced-motion` honoured everywhere
```

Accessibility rules:
- Every spoken move has visible captions (P2-07) and is announced to a screen reader via a
  polite live region; the early band's picture answers carry alt text with the spoken word.
- Focus order follows reading order; the visible stop button (P2-06) is always reachable by
  keyboard and is the first tab stop while Aria speaks.
- Colour is never the only carrier of right/wrong.
- No motion that cannot be turned off; no flashing above 3 Hz.

### Edge cases
- iOS Safari suspends `AudioContext` on backgrounding: resume on `visibilitychange`; if
  resume fails, show the visible-welcome path and unlock on the next natural tap (P2-08),
  never a "tap Aria" demand.
- iPad with a Bluetooth speaker: echo cancellation may not apply; measure barge-in false
  positives and, above threshold, fall back to push-to-talk with a clear label.
- Chromebook managed policy blocks the mic: permission returns `denied` permanently; the
  device fallback screen explains it in parent language and offers text/tap.
- Orientation change mid-session: layout reflows with no lost state; the session machine is
  not remounted.
- 200% zoom / large text: no clipped controls; tested by axe + a viewport at 320 CSS px.
- Screen reader user in the senior band: captions region announces only new sentences, not
  the whole transcript on every update.
- Low-end laptop CPU: local VAD (P2-06) drops frames; the client reports `vad_dropped` and
  the server-confirmed interrupt path still works, tested with CPU throttling in Playwright.

## Acceptance criteria

- [x] `device-matrix.md` lists every Tier 1 and Tier 2 device with its expected behaviour.
- [ ] Device e2e specs run in CI for WebKit, Chromium and an Android descriptor, each
      completing arrival → speech → interrupt → answer with a fake stream. **Partly done:** the
      three projects exist and run the fallback, consent and orientation paths. The voice path
      needs LiveKit (X-01).
- [x] axe-core reports zero serious/critical violations on all twelve band screens.
- [ ] Manual script completed on real Tier 1 hardware with results recorded in the PR; every
      failure has a linked fix or ticket.
- [x] Autoplay-blocked, mic-denied and no-WebRTC each reach the fallback screen with no
      demand to click Aria. Blocked autoplay waits for the next natural tap rather than
      showing a screen, as the edge cases ask. It is unit-tested; a browser run needs LiveKit.
- [x] Tap targets meet the size rule in every band, asserted by a test.
- [x] `prefers-reduced-motion` disables every non-essential animation.
- [ ] Barge-in silence p95 < 250ms on each Tier 1 device in the manual run.

## Verification

```bash
npm run e2e -w @aria/web -- devices a11y
npm run e2e:baseline -w @aria/web
```

## References

- `master-plan.md` §4.7 (browser reality), §5
- `realtime-agent-harness.md` — barge-in, autoplay sections
- P0-07, P2-06, P2-07, P2-08
