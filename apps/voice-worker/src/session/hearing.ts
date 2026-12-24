import { AgentSessionEventTypes, type voice } from '@livekit/agents';

import type { VoiceWorkerState } from '@aria/shared';

import type { LocalParticipant } from '@livekit/rtc-node';

const encoder = new TextEncoder();

type Transcribed = Readonly<{ transcript: string; isFinal: boolean }>;

/**
 * P4-08: the child's words as the recogniser hears them, draft by draft, for the screen only.
 *
 * The passage reader follows these with a highlight so a young reader can keep their place.
 * Drafts and the final alike are sent — the final is the draft that stopped changing, and it
 * is what confirms the last words read. Nothing here reaches the API: grading still happens
 * on the final transcript through the turn, exactly as before.
 */
export function hearingState(event: Transcribed): VoiceWorkerState | null {
  const text = event.transcript.trim().slice(0, 2_000);
  return text === '' ? null : { kind: 'HEARING', text };
}

/**
 * Lossy on purpose: a dropped draft is replaced by the next one a moment later, and a reliable
 * channel would queue stale drafts behind each other while the child keeps reading.
 */
export function bindHearing(
  session: Pick<voice.AgentSession, 'on'>,
  participant: Pick<LocalParticipant, 'publishData'>,
): void {
  session.on(AgentSessionEventTypes.UserInputTranscribed, (event) => {
    const state = hearingState(event);
    if (state === null) return;
    void participant
      .publishData(encoder.encode(JSON.stringify(state)), {
        reliable: false,
        topic: 'aria.voice-state',
      })
      .catch(() => undefined);
  });
}
