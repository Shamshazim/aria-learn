import type { Span, TraceContext, Tracer } from '@aria/shared';

/**
 * X-04: one voice turn as one trace, from the worker's side.
 *
 * The turn opens when the child's speech is final and closes when Aria's reply has finished
 * playing. Its milestones — the first gated sentence back from the API, the first audio — are
 * offsets on the turn span, in milliseconds from speech-final. The API's own spans join the same
 * trace through the `traceparent` the tutor client sends with the turn (`current()`).
 *
 * An interruption is its own span: from the child talking over Aria to Aria going silent, the
 * second §11 bar. Nothing here records what anyone said.
 */
export type TurnTracing = Readonly<{
  speechFinal(): void;
  /** The open turn's context, for the `traceparent` on the API call; null between turns. */
  current(): TraceContext | null;
  firstSentence(): void;
  firstAudio(): void;
  playbackEnd(): void;
  interrupted(): void;
  silenced(): void;
}>;

export function createTurnTracing(deps: {
  tracer: Tracer;
  now(): number;
  sessionId: string;
}): TurnTracing {
  let turn: Readonly<{ span: Span; startedAt: number; marked: Set<string> }> | null = null;
  let interruption: Span | null = null;
  const mark = (name: string): void => {
    if (turn === null || turn.marked.has(name)) return;
    turn.marked.add(name);
    turn.span.set(`voice.${name}_ms`, Math.max(0, Math.round(deps.now() - turn.startedAt)));
  };
  const closeTurn = (outcome: string): void => {
    if (turn === null) return;
    turn.span.set('voice.outcome', outcome);
    turn.span.end();
    turn = null;
  };
  return {
    speechFinal: () => {
      // A turn the child spoke over before it finished playing ends here, by name.
      closeTurn('superseded');
      turn = {
        span: deps.tracer.start('voice.turn', { attributes: { 'session.id': deps.sessionId } }),
        startedAt: deps.now(),
        marked: new Set(),
      };
    },
    current: () => turn?.span.context ?? null,
    firstSentence: () => {
      mark('first_sentence');
    },
    firstAudio: () => {
      mark('first_audio');
    },
    playbackEnd: () => {
      mark('playback_end');
      closeTurn('played');
    },
    interrupted: () => {
      if (interruption !== null) return;
      interruption = deps.tracer.start('voice.interrupt', {
        parent: turn?.span.context ?? null,
        attributes: { 'session.id': deps.sessionId },
      });
    },
    silenced: () => {
      interruption?.end();
      interruption = null;
    },
  };
}
