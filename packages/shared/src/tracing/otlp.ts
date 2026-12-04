import type { SpanAttribute, SpanRecord } from './tracer';

/**
 * OTLP over HTTP, JSON encoding (X-04): the protocol every OpenTelemetry collector and most
 * tracing backends accept at `POST <endpoint>/v1/traces`. Written out here instead of pulling
 * in the OpenTelemetry SDK, because exporting finished spans is all this needs.
 */
export type OtlpExporter = Readonly<{
  export(span: SpanRecord): void;
  /** Sends whatever is buffered now; resolves even if the collector is down. */
  flush(): Promise<void>;
}>;

const BATCH_SIZE = 50;

/** The one call the exporter makes; `fetch` satisfies it in the browser and in Node. */
export type OtlpFetch = (
  url: string,
  init: Readonly<{ method: 'POST'; headers: Record<string, string>; body: string }>,
) => Promise<Readonly<{ ok: boolean; status: number }>>;

export function createOtlpExporter(deps: {
  endpoint: string;
  service: string;
  headers?: Readonly<Record<string, string>>;
  fetcher: OtlpFetch;
  /** Told about a batch that could not be delivered. Tracing never fails a request. */
  onError?(error: unknown): void;
}): OtlpExporter {
  const fetcher = deps.fetcher;
  const url = `${deps.endpoint.replace(/\/+$/u, '')}/v1/traces`;
  let buffer: SpanRecord[] = [];
  const flush = async (): Promise<void> => {
    if (buffer.length === 0) return;
    const batch = buffer;
    buffer = [];
    try {
      const response = await fetcher(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...deps.headers },
        body: JSON.stringify(toOtlp(deps.service, batch)),
      });
      if (!response.ok) deps.onError?.(new Error(`collector answered ${String(response.status)}`));
    } catch (error) {
      deps.onError?.(error);
    }
  };
  return {
    export: (span) => {
      buffer.push(span);
      if (buffer.length >= BATCH_SIZE) void flush();
    },
    flush,
  };
}

/** The OTLP/JSON body for one service's spans. Times are Unix nanoseconds, as strings. */
export function toOtlp(service: string, spans: readonly SpanRecord[]): unknown {
  return {
    resourceSpans: [
      {
        resource: { attributes: [attribute('service.name', service)] },
        scopeSpans: [
          {
            scope: { name: 'aria' },
            spans: spans.map((span) => ({
              traceId: span.traceId,
              spanId: span.spanId,
              ...(span.parentSpanId === null ? {} : { parentSpanId: span.parentSpanId }),
              name: span.name,
              kind: 1,
              startTimeUnixNano: nanos(span.startMs),
              endTimeUnixNano: nanos(span.endMs),
              attributes: Object.entries(span.attributes).map(([key, value]) =>
                attribute(key, value),
              ),
              status: { code: span.status === 'ok' ? 1 : 2 },
            })),
          },
        ],
      },
    ],
  };
}

function nanos(ms: number): string {
  return (BigInt(Math.round(ms * 1_000)) * 1_000n).toString();
}

function attribute(key: string, value: SpanAttribute) {
  if (typeof value === 'boolean') return { key, value: { boolValue: value } };
  if (typeof value === 'number') {
    return Number.isInteger(value)
      ? { key, value: { intValue: String(value) } }
      : { key, value: { doubleValue: value } };
  }
  return { key, value: { stringValue: value } };
}
