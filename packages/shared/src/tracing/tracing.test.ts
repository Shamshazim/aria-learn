import { describe, expect, it, vi } from 'vitest';

import { createOtlpExporter, toOtlp } from './otlp';
import { formatTraceparent, parseTraceparent } from './trace-context';
import { createTracer, type SpanRecord } from './tracer';

const VALID = '00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01';

describe('traceparent (X-04)', () => {
  it('round-trips a valid header', () => {
    const context = parseTraceparent(VALID);

    expect(context).toEqual({
      traceId: '4bf92f3577b34da6a3ce929d0e0e4736',
      spanId: '00f067aa0ba902b7',
      sampled: true,
    });
    expect(formatTraceparent(context ?? { traceId: '', spanId: '', sampled: false })).toBe(VALID);
  });

  it.each([
    ['nothing', undefined],
    ['garbage', 'not-a-trace'],
    ['another version', VALID.replace(/^00/u, '01')],
    ['an all-zero trace id', `00-${'0'.repeat(32)}-00f067aa0ba902b7-01`],
    ['an all-zero span id', `00-4bf92f3577b34da6a3ce929d0e0e4736-${'0'.repeat(16)}-01`],
  ])('treats %s as no trace at all', (_label, header) => {
    expect(parseTraceparent(header)).toBeNull();
  });

  it('reads the sampled flag', () => {
    expect(parseTraceparent(VALID.replace(/01$/u, '00'))?.sampled).toBe(false);
  });
});

describe('the tracer', () => {
  function recording() {
    const spans: SpanRecord[] = [];
    let now = 1_000;
    const tracer = createTracer({ now: () => now, sink: (span) => spans.push(span) });
    return { spans, tracer, tick: (ms: number) => (now += ms) };
  }

  it('nests a child under its parent, in the parent’s trace', () => {
    const { spans, tracer, tick } = recording();
    const root = tracer.start('turn', { attributes: { 'session.id': 's-1' } });
    const child = tracer.start('tutor.policy', { parent: root.context });
    tick(12);
    child.end();
    root.end();

    expect(spans).toHaveLength(2);
    expect(spans[0]).toMatchObject({
      name: 'tutor.policy',
      traceId: root.context.traceId,
      parentSpanId: root.context.spanId,
      startMs: 1_000,
      endMs: 1_012,
    });
    expect(spans[1]).toMatchObject({
      name: 'turn',
      parentSpanId: null,
      attributes: { 'session.id': 's-1' },
    });
  });

  it('continues a trace from another service', () => {
    const { spans, tracer } = recording();
    tracer.start('http POST /student/session/turn', { parent: parseTraceparent(VALID) }).end();

    expect(spans[0]).toMatchObject({
      traceId: '4bf92f3577b34da6a3ce929d0e0e4736',
      parentSpanId: '00f067aa0ba902b7',
    });
  });

  it('ends a span once, records a failure, and drops spans the caller chose not to sample', () => {
    const { spans, tracer } = recording();
    const failing = tracer.start('tutor.content');
    failing.fail();
    failing.end();
    failing.end();
    tracer.start('ignored', { parent: parseTraceparent(VALID.replace(/01$/u, '00')) }).end();

    expect(spans).toHaveLength(1);
    expect(spans[0]?.status).toBe('error');
  });
});

describe('the OTLP exporter', () => {
  const SPAN: SpanRecord = {
    traceId: '4bf92f3577b34da6a3ce929d0e0e4736',
    spanId: '00f067aa0ba902b7',
    parentSpanId: null,
    name: 'tutor.policy',
    startMs: 1_000.5,
    endMs: 1_012,
    attributes: { 'http.status_code': 200, 'turn.kind': 'ANSWER', cached: true, ratio: 0.5 },
    status: 'ok',
  };

  it('writes OTLP JSON: nanosecond strings, typed attributes, the service named', () => {
    expect(toOtlp('aria-api', [SPAN])).toEqual({
      resourceSpans: [
        {
          resource: { attributes: [{ key: 'service.name', value: { stringValue: 'aria-api' } }] },
          scopeSpans: [
            {
              scope: { name: 'aria' },
              spans: [
                {
                  traceId: SPAN.traceId,
                  spanId: SPAN.spanId,
                  name: 'tutor.policy',
                  kind: 1,
                  startTimeUnixNano: '1000500000',
                  endTimeUnixNano: '1012000000',
                  attributes: [
                    { key: 'http.status_code', value: { intValue: '200' } },
                    { key: 'turn.kind', value: { stringValue: 'ANSWER' } },
                    { key: 'cached', value: { boolValue: true } },
                    { key: 'ratio', value: { doubleValue: 0.5 } },
                  ],
                  status: { code: 1 },
                },
              ],
            },
          ],
        },
      ],
    });
  });

  it('posts a batch to <endpoint>/v1/traces with the configured headers', async () => {
    const fetcher = vi.fn(() => Promise.resolve({ ok: true, status: 200 }));
    const exporter = createOtlpExporter({
      endpoint: 'https://otel.example.test/',
      service: 'aria-api',
      headers: { authorization: 'Bearer collector-token' },
      fetcher,
    });

    exporter.export(SPAN);
    await exporter.flush();
    await exporter.flush();

    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(fetcher).toHaveBeenCalledWith('https://otel.example.test/v1/traces', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer collector-token' },
      body: JSON.stringify(toOtlp('aria-api', [SPAN])),
    });
  });

  it('never throws when the collector is down, and says so', async () => {
    const onError = vi.fn();
    const exporter = createOtlpExporter({
      endpoint: 'https://otel.example.test',
      service: 'aria-api',
      fetcher: () => Promise.reject(new Error('ECONNREFUSED')),
      onError,
    });

    exporter.export(SPAN);
    await expect(exporter.flush()).resolves.toBeUndefined();
    expect(onError).toHaveBeenCalledTimes(1);
  });
});
