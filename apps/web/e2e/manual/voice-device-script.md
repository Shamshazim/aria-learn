# Voice on real devices: the manual script (X-03)

Run this on every Tier 1 device in [`dev-docs/qa/device-matrix.md`](../../../../dev-docs/qa/device-matrix.md)
before a release that touches voice. Paste the results table into the PR. For every failure,
link a fix or a ticket.

**Why it is manual:** a browser test has no real microphone, speaker, echo canceller or autoplay
policy. These checks are about exactly those.

## Setup

- A deployed environment with LiveKit and the voice worker running, and a child account whose
  parent has turned voice on.
- The device on a table at a child's height, with its own speaker (not headphones) and volume at
  about 60%.
- A second person to time things with a stopwatch app, or a screen recording to time them from
  afterwards.

## Steps

1. **Arrival, autoplay.** Open the class picker and choose a class. Do not tap anything else.
   - Pass: either Aria is heard, or the session shows on screen and Aria is heard after the first
     answer tap. Nothing asks the child to tap Aria or a "start" button.
2. **Speak.** Answer the first question out loud.
   - Pass: the answer is heard and the session moves on.
3. **Interrupt.** While Aria is mid-sentence, say "wait" at a normal speaking volume.
   - Pass: she is silent within 250 ms (time 5 interruptions and record the slowest).
4. **Echo.** Let Aria speak three full turns without the child talking.
   - Pass: no turn is cut off by her own voice. Record any false interruptions.
5. **Answer by tap.** Tap an answer instead of speaking.
   - Pass: it is accepted, and Aria responds out loud.
6. **Background.** Switch to another app for 30 seconds, then come back.
   - Pass: the session is still there. Aria can be interrupted again (VAD resumed), and if sound
     stays silent, the next tap brings it back.
7. **Rotate.** Turn the device 90° mid-question.
   - Pass: the layout reflows, and the question and session are not lost.
8. **Mic refused.** In site settings, block the microphone, then reload.
   - Pass: the device fallback says "Voice is off on this device…", with a grown-up line about
     site settings. Taps still answer.
9. **Bluetooth speaker** (iPad only, if one is available). Repeat steps 3–4.
   - Record false interruptions. If they happen on more than 1 turn in 5, file a ticket for the
     push-to-talk fallback.
10. **Screen reader** (VoiceOver on iPad, ChromeVox on Chromebook). In the senior band, answer
    one question.
    - Pass: each new caption sentence is announced once, not the whole transcript again.

## Results

| Device / OS / browser | 1 Autoplay | 2 Speak | 3 Interrupt p95 (ms) | 4 Echo false cuts | 5 Tap | 6 Background | 7 Rotate | 8 Mic refused | 9 Bluetooth | 10 Screen reader | Notes |
| --------------------- | ---------- | ------- | -------------------- | ----------------- | ----- | ------------ | -------- | ------------- | ----------- | ---------------- | ----- |
|                       |            |         |                      |                   |       |              |          |               |             |                  |       |
