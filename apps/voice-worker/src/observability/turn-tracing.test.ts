import { describe, expect, it, vi } from 'vitest';

import { createTracer, type SpanRecord } from '@aria/shared';

import { buildTracer } from '@/observability/tracing.runtime';
import { createTurnTracing } from '@/observability/turn-tracing';

/** X-04: one voice turn, from speech-final to the end of playback, as one span with milestones. */
function build() {
  const spans: SpanRecord[] = [];
  let now = 0;
  const tracing = createTurnTracing({
    tracer: createTracer({ now: () => now, sink: (span) => spans.push(span) }),
    now: () => now,
    sessionId: 'session-1',
  });
  return { spans, tracing, at: (ms: number) => (now = ms) };
}

describe('a traced voice turn', () => {
  it('opens at speech-final, marks the first sentence and first audio, and closes at playback end', () => {
    const { spans, tracing, at } = build();
    tracing.speechFinal();
    at(420);
    tracing.firstSentence();
    at(610);
    tracing.firstAudio();
    tracing.firstAudio();
    at(2_900);
    tracing.playbackEnd();

    expect(spans).toHaveLength(1);
    expect(spans[0]).toMatchObject({
      name: 'voice.turn',
      startMs: 0,
      endMs: 2_900,
      attributes: {
        'session.id': 'session-1',
        'voice.first_sentence_ms': 420,
        'voice.first_audio_ms': 610,
        'voice.playback_end_ms': 2_900,
        'voice.outcome': 'played',
      },
    });
    expect(tracing.current()).toBeNull();
  });

  it('hands the open turn’s context to the API call, so the API’s spans join it', () => {
    const { tracing } = build();
    tracing.speechFinal();

    expect(tracing.current()?.traceId).toMatch(/^[0-9a-f]{32}$/u);
  });

  it('closes a turn the child spoke over as superseded when the next one starts', () => {
    const { spans, tracing } = build();
    tracing.speechFinal();
    tracing.speechFinal();

    expect(spans[0]?.attributes['voice.outcome']).toBe('superseded');
    expect(tracing.current()).not.toBeNull();
  });

  it('times an interruption from the child talking over Aria to her going silent, inside the turn', () => {
    const { spans, tracing, at } = build();
    tracing.speechFinal();
    const turn = tracing.current();
    at(1_000);
    tracing.interrupted();
    tracing.interrupted();
    at(1_180);
    tracing.silenced();

    const interrupt = spans.find((span) => span.name === 'voice.interrupt');
    expect(interrupt).toMatchObject({
      traceId: turn?.traceId,
      parentSpanId: turn?.spanId,
      startMs: 1_000,
      endMs: 1_180,
    });
    expect(spans.filter((span) => span.name === 'voice.interrupt')).toHaveLength(1);
  });
});

describe('the worker’s tracer', () => {
  it('records and sends nothing with no collector configured', () => {
    const fetcher = vi.fn<typeof fetch>();
    const tracer = buildTracer({}, fetcher);
    tracer.start('voice.turn').end();

    expect(fetcher).not.toHaveBeenCalled();
  });
});
