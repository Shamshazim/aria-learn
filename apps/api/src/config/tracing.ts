import { z } from 'zod';

/**
 * Traces (X-04), named the way every OpenTelemetry tool names them, so a collector's own
 * instructions apply unchanged. No endpoint, no export: tracing is off and costs nothing.
 */
export const tracingEnvSchema = z.object({
  OTEL_EXPORTER_OTLP_ENDPOINT: z.url().optional(),
  /** `key=value,key=value`, e.g. a collector's auth header. Treated as a secret. */
  OTEL_EXPORTER_OTLP_HEADERS: z.string().max(2_000).optional(),
  OTEL_SERVICE_NAME: z.string().trim().min(1).max(60).default('aria-api'),
});

export type TracingConfig = Readonly<{
  service: string;
  /** Absent where no collector is configured. */
  exporter: Readonly<{ endpoint: string; headers: Readonly<Record<string, string>> }> | undefined;
}>;

export function toTracingConfig(env: z.infer<typeof tracingEnvSchema>): TracingConfig {
  const endpoint = env.OTEL_EXPORTER_OTLP_ENDPOINT;
  return {
    service: env.OTEL_SERVICE_NAME,
    exporter:
      endpoint === undefined
        ? undefined
        : { endpoint, headers: parseHeaders(env.OTEL_EXPORTER_OTLP_HEADERS ?? '') },
  };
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
