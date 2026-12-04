import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';

import { createTracer, type SpanRecord } from '@aria/shared';

import { traceRequests, withSpan } from '@/observability/tracing/request-trace';

/** X-04: one server span per request, continuing the caller's trace, with nested steps. */
const INCOMING = '00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01';

function app() {
  const spans: SpanRecord[] = [];
  const tracer = createTracer({ now: () => Date.now(), sink: (span) => spans.push(span) });
  const server = express();
  server.use(traceRequests(tracer));
  server.post('/student/session/:id/turn', async (_req, response) => {
    await withSpan(tracer, 'tutor.policy', async () => {
      await withSpan(tracer, 'tutor.plan', () => Promise.resolve());
    });
    response.status(200).json({ ok: true });
  });
  server.get('/broken', () => {
    throw new Error('the child said something private');
  });
  return { server, spans };
}

describe('request tracing', () => {
  it('continues the caller’s trace, and nests each step under the request', async () => {
    const { server, spans } = app();

    await request(server)
      .post('/student/session/abc-123/turn')
      .set('traceparent', INCOMING)
      .expect(200);

    const http = spans.find((span) => span.name === 'HTTP POST');
    const policy = spans.find((span) => span.name === 'tutor.policy');
    const plan = spans.find((span) => span.name === 'tutor.plan');
    expect(http).toMatchObject({
      traceId: '4bf92f3577b34da6a3ce929d0e0e4736',
      parentSpanId: '00f067aa0ba902b7',
      attributes: { 'http.route': '/student/session/:id/turn', 'http.status_code': 200 },
    });
    expect(policy).toMatchObject({ traceId: http?.traceId, parentSpanId: http?.spanId });
    expect(plan).toMatchObject({ traceId: http?.traceId, parentSpanId: policy?.spanId });
    // The route template, never the path: ids stay out of traces.
    expect(JSON.stringify(spans)).not.toContain('abc-123');
  });

  it('starts a new trace when the caller sent none, or sent garbage', async () => {
    const { server, spans } = app();

    await request(server).post('/student/session/1/turn').set('traceparent', 'garbage').expect(200);

    expect(spans.find((span) => span.name === 'HTTP POST')?.parentSpanId).toBeNull();
  });

  it('marks a failed request, and records nothing of the error', async () => {
    const { server, spans } = app();

    await request(server).get('/broken').expect(500);

    const http = spans.find((span) => span.name === 'HTTP GET');
    expect(http?.status).toBe('error');
    expect(JSON.stringify(spans)).not.toContain('private');
  });
});
