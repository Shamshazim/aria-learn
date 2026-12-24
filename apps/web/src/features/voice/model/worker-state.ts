import type { AgentState, VoiceWorkerState } from '@aria/shared';

import type { VoiceState } from '@/features/voice/model/voice-state';
import { publishClientEvent } from '@/features/voice/model/voice-transport';
import { workerReadyAcknowledgement } from '@/features/voice/model/worker-ready';

import type { Room } from 'livekit-client';

export type WorkerStateInput = Readonly<{
  enabled: boolean;
  acknowledgedSeq(): number;
  setState: React.Dispatch<React.SetStateAction<VoiceState>>;
  /** `SPEECH_FINISHED`: the worker's playback cursor, to acknowledge and store. */
  acknowledgeDelivered(serverSeq: number): void;
  /** Aria started or stopped talking; the session's status line follows the voice. */
  onAgentState?(state: AgentState): void;
}>;

/** What each thing the worker says about itself does to the voice state on screen. */
export function applyWorkerState(
  room: Room,
  state: VoiceWorkerState,
  input: WorkerStateInput,
): void {
  switch (state.kind) {
    case 'WORKER_READY': {
      const acknowledgement = workerReadyAcknowledgement(
        state,
        input.enabled,
        input.acknowledgedSeq(),
      );
      if (acknowledgement !== null) {
        void publishClientEvent(room, acknowledgement).catch(() => undefined);
      }
      input.setState((current) => ({
        ...current,
        talks: state.talks,
        status: statusWhenReady(room, input.enabled),
      }));
      return;
    }
    case 'METRICS_UNAVAILABLE':
      return;
    case 'SPEECH_FINISHED':
      input.acknowledgeDelivered(state.acknowledgedSeq);
      // The pipeline voice has no agent states; playback ending is when it stops speaking.
      input.setState((current) => ({ ...current, speaking: false }));
      input.onAgentState?.('listening');
      return;
    case 'CAPTION':
    case 'HEARD':
    case 'HEARING':
      applyWords(state, input.setState);
      return;
    case 'AGENT_STATE':
      input.setState((current) => ({
        ...current,
        speaking: state.state === 'speaking',
        // A new turn starts with an empty transcript, so the screen shows this turn only.
        transcript: state.state === 'speaking' && !current.speaking ? '' : current.transcript,
      }));
      input.onAgentState?.(state.state);
      return;
    case 'TRANSCRIPT_UNCLEAR':
      input.setState((current) => ({
        ...current,
        caption: "I didn't catch that. Please try again.",
        status: current.status === 'muted' ? 'muted' : 'listening',
      }));
      return;
    default:
      return assertNever(state);
  }
}

type WordsState = Extract<VoiceWorkerState, { kind: 'CAPTION' | 'HEARD' | 'HEARING' }>;

/** Words either side said: Aria's sentence for the caption, the child's for "You" and reading. */
function applyWords(
  state: WordsState,
  setState: React.Dispatch<React.SetStateAction<VoiceState>>,
): void {
  if (state.kind === 'HEARD') {
    setState((current) => ({ ...current, heard: state.text }));
    return;
  }
  if (state.kind === 'HEARING') {
    setState((current) => ({ ...current, hearing: state.text }));
    return;
  }
  setState((current) => ({
    ...current,
    caption: state.text,
    transcript: current.transcript === '' ? state.text : `${current.transcript} ${state.text}`,
  }));
}

export function statusWhenReady(room: Room, enabled: boolean): VoiceState['status'] {
  if (!enabled) return 'ready';
  return room.localParticipant.isMicrophoneEnabled ? 'listening' : 'muted';
}

function assertNever(value: never): never {
  throw new Error(`Unhandled worker state: ${String(value)}`);
}
