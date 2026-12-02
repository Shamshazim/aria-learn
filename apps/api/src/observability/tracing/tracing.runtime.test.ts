import { describe, expect, it, vi } from 'vitest';

import { toTracingConfig } from '@/config/tracing';
import { createTracing } from '@/observability/tracing/tracing.runtime';

describe('the process tracer (X-04)', () => {
  it('sends nothing anywhere with no collector configured', async () => {
    const fetcher = vi.fn<typeof fetch>();
    const tracing = createTracing(
      toTracingConfig({ OTEL_SERVICE_NAME: 'aria-api' }),
      { warn: vi.fn() },
      fetcher,
    );

    tracing.tracer.start('tutor.policy').end();
    await tracing.flush();

    expect(fetcher).not.toHaveBeenCalled();
  });

  it('exports to the collector with its headers, and flushes on shutdown', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 200 }));
    const config = toTracingConfig({
      OTEL_EXPORTER_OTLP_ENDPOINT: 'https://otel.example.test',
      OTEL_EXPORTER_OTLP_HEADERS: 'Authorization=Bearer%20collector-token,x-team=aria',
      OTEL_SERVICE_NAME: 'aria-api',
    });
    const tracing = createTracing(config, { warn: vi.fn() }, fetcher);

    tracing.tracer.start('tutor.policy').end();
    await tracing.flush();

    const [url, init] = fetcher.mock.calls[0] ?? [];
    expect(url).toBe('https://otel.example.test/v1/traces');
    expect(new Headers(init?.headers).get('authorization')).toBe('Bearer collector-token');
    expect(new Headers(init?.headers).get('x-team')).toBe('aria');
    expect(typeof init?.body === 'string' ? init.body : '').toContain('"tutor.policy"');
  });

  it('logs a collector that is down, and never throws', async () => {
    const warn = vi.fn();
    const config = toTracingConfig({
      OTEL_EXPORTER_OTLP_ENDPOINT: 'https://otel.example.test',
      OTEL_SERVICE_NAME: 'aria-api',
    });
    const tracing = createTracing(config, { warn }, () =>
      Promise.reject(new Error('ECONNREFUSED')),
    );

    tracing.tracer.start('tutor.policy').end();
    await expect(tracing.flush()).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalledTimes(1);
  });
});
