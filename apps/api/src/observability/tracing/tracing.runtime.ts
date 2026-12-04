import { createOtlpExporter, createTracer, NOOP_TRACER, type Tracer } from '@aria/shared';

import type { TracingConfig } from '@/config/tracing';
import type { Logger } from '@/lib/logger';

/**
 * The process's tracer (X-04). With a collector configured, ended spans are batched to it over
 * OTLP/HTTP; without one, nothing is recorded or sent. Export never fails a request: a collector
 * that is down is a log line.
 */
export function createTracing(
  config: TracingConfig,
  logger: Pick<Logger, 'warn'>,
  fetcher: typeof globalThis.fetch = globalThis.fetch.bind(globalThis),
): Readonly<{ tracer: Tracer; flush(): Promise<void> }> {
  const exporter = config.exporter;
  if (exporter === undefined) return { tracer: NOOP_TRACER, flush: () => Promise.resolve() };
  const otlp = createOtlpExporter({
    endpoint: exporter.endpoint,
    service: config.service,
    headers: exporter.headers,
    fetcher,
    onError: (error) => {
      logger.warn({ err: error, event: 'trace_export_failed' }, 'Traces could not be exported');
    },
  });
  // Half-full batches still leave within a few seconds of a quiet period.
  const timer = setInterval(() => void otlp.flush(), 5_000);
  timer.unref();
  return {
    tracer: createTracer({
      now: () => performance.timeOrigin + performance.now(),
      sink: otlp.export,
    }),
    flush: () => {
      clearInterval(timer);
      return otlp.flush();
    },
  };
}
