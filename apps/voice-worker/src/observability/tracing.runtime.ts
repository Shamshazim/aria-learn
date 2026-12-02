import { createOtlpExporter, createTracer, NOOP_TRACER, type Tracer } from '@aria/shared';

/**
 * The worker's tracer (X-04): the same standard settings the API reads. With no collector
 * configured, nothing is recorded or sent. One per process, shared by every room it serves.
 */
let shared: Tracer | null = null;

export function workerTracer(
  source: NodeJS.ProcessEnv = process.env,
  fetcher: typeof globalThis.fetch = globalThis.fetch.bind(globalThis),
): Tracer {
  if (shared !== null) return shared;
  shared = buildTracer(source, fetcher);
  return shared;
}

export function buildTracer(source: NodeJS.ProcessEnv, fetcher: typeof globalThis.fetch): Tracer {
  const endpoint = source.OTEL_EXPORTER_OTLP_ENDPOINT?.trim();
  if (endpoint === undefined || endpoint === '') return NOOP_TRACER;
  const exporter = createOtlpExporter({
    endpoint,
    service: serviceName(source.OTEL_SERVICE_NAME),
    headers: parseHeaders(source.OTEL_EXPORTER_OTLP_HEADERS ?? ''),
    fetcher,
  });
  setInterval(() => void exporter.flush(), 5_000).unref();
  return createTracer({
    now: () => performance.timeOrigin + performance.now(),
    sink: exporter.export,
  });
}

/** A blank name is no name: the default stands. */
function serviceName(value: string | undefined): string {
  const name = value?.trim() ?? '';
  return name === '' ? 'aria-voice-worker' : name;
}

function parseHeaders(value: string): Readonly<Record<string, string>> {
  return Object.fromEntries(
    value
      .split(',')
      .map((pair) => pair.split('='))
      .filter((parts): parts is [string, string] => parts.length === 2 && parts[0] !== '')
      .map(([key, raw]) => [key.trim().toLowerCase(), decodeURIComponent(raw.trim())]),
  );
}
