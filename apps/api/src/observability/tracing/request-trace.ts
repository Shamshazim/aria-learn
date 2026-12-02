import { AsyncLocalStorage } from 'node:async_hooks';

import {
  parseTraceparent,
  TRACEPARENT_HEADER,
  type SpanAttribute,
  type TraceContext,
  type Tracer,
} from '@aria/shared';

import type { NextFunction, Request, RequestHandler, Response } from 'express';

/**
 * The trace a request belongs to (X-04), carried through its async work so a span started deep
 * in the tutor turn is a child of the request without every function passing it along.
 */
const current = new AsyncLocalStorage<TraceContext>();

export function currentTrace(): TraceContext | null {
  return current.getStore() ?? null;
}

/**
 * One server span per request: a child of the caller's `traceparent` when it sent one (the
 * voice worker, the browser), the root of a new trace when not. Named by method and the route
 * template — never the path itself, which carries ids.
 */
export function traceRequests(tracer: Tracer): RequestHandler {
  return (req: Request, response: Response, next: NextFunction): void => {
    const header = req.headers[TRACEPARENT_HEADER];
    const span = tracer.start(`HTTP ${req.method}`, {
      parent: parseTraceparent(Array.isArray(header) ? header[0] : header),
      attributes: { 'http.method': req.method },
    });
    response.on('finish', () => {
      const template = routeTemplate(req);
      if (template !== null) span.set('http.route', template);
      span.set('http.status_code', response.statusCode);
      if (response.statusCode >= 500) span.fail();
      span.end();
    });
    current.run(span.context, () => {
      next();
    });
  };
}

/** `operation`, as a child span of whatever trace is current. A throw marks it failed. */
export async function withSpan<T>(
  tracer: Tracer,
  name: string,
  operation: () => Promise<T>,
  attributes?: Readonly<Record<string, SpanAttribute>>,
): Promise<T> {
  const span = tracer.start(name, {
    parent: currentTrace(),
    ...(attributes === undefined ? {} : { attributes: { ...attributes } }),
  });
  try {
    return await current.run(span.context, operation);
  } catch (error) {
    span.fail();
    throw error;
  } finally {
    span.end();
  }
}

/**
 * One span per step of a tutor turn — load, policy, plan, content, commit — so a slow turn says
 * which step was slow. No tracer, no spans, and the step runs exactly as before.
 */
export function stepTracer(tracer: Tracer | undefined) {
  return <T>(
    name: string,
    run: () => Promise<T>,
    attributes?: Readonly<Record<string, string>>,
  ): Promise<T> => (tracer === undefined ? run() : withSpan(tracer, name, run, attributes));
}

/** `/student/session/turn`, not `/student/session/abc-123`: Express's matched route, if any. */
function routeTemplate(req: Request): string | null {
  const route: unknown = req.route;
  if (typeof route !== 'object' || route === null) return null;
  const path: unknown = Reflect.get(route, 'path');
  return typeof path === 'string' ? `${req.baseUrl}${path}` : null;
}
