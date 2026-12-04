import { newSpanId, newTraceId, type TraceContext } from './trace-context';

/**
 * Spans, provider-neutral (X-04). A span is a named stretch of one turn with a start, an end
 * and a few attributes. Attributes are ids, routes, kinds and counts — never what a child said,
 * never a name, never a fact about them: a trace is an operator's tool, and it is exported.
 */
export type SpanAttribute = string | number | boolean;

export type SpanRecord = Readonly<{
  traceId: string;
  spanId: string;
  parentSpanId: string | null;
  name: string;
  startMs: number;
  endMs: number;
  attributes: Readonly<Record<string, SpanAttribute>>;
  status: 'ok' | 'error';
}>;

export type Span = Readonly<{
  context: TraceContext;
  set(key: string, value: SpanAttribute): void;
  /** Marks the span failed. The error's message is not recorded: it can carry child text. */
  fail(): void;
  end(): void;
}>;

export type Tracer = Readonly<{
  /** A child of `parent`, or the root of a new trace when there is none. */
  start(
    name: string,
    options?: Readonly<{
      parent?: TraceContext | null;
      attributes?: Record<string, SpanAttribute>;
    }>,
  ): Span;
}>;

export function createTracer(deps: {
  now(): number;
  /** Where ended spans go; an exporter, or a test's array. */
  sink(span: SpanRecord): void;
}): Tracer {
  return {
    start: (name, options) => {
      const parent = options?.parent ?? null;
      const context: TraceContext = {
        traceId: parent?.traceId ?? newTraceId(),
        spanId: newSpanId(),
        sampled: parent?.sampled ?? true,
      };
      const startMs = deps.now();
      const attributes: Record<string, SpanAttribute> = { ...options?.attributes };
      let status: SpanRecord['status'] = 'ok';
      let ended = false;
      return {
        context,
        set: (key, value) => {
          attributes[key] = value;
        },
        fail: () => {
          status = 'error';
        },
        end: () => {
          if (ended) return;
          ended = true;
          if (!context.sampled) return;
          deps.sink({
            traceId: context.traceId,
            spanId: context.spanId,
            parentSpanId: parent?.spanId ?? null,
            name,
            startMs,
            endMs: deps.now(),
            attributes: { ...attributes },
            status,
          });
        },
      };
    },
  };
}

/** A tracer that records nothing, for a deployment with no collector configured. */
export const NOOP_TRACER: Tracer = createTracer({ now: () => 0, sink: () => undefined });
