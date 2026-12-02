import type { Tracer } from '@aria/shared';

import type { loadAiConfig } from '@/ai/provider';
import type { createAiRuntime } from '@/ai/runtime';
import { createApp } from '@/app';
import { createAccountRuntime } from '@/billing/account.runtime';
import type { AppConfig, readConfigOrExit } from '@/config';
import { systemClock } from '@/lib/clock';
import { uuidGenerator } from '@/lib/ids';
import type { Logger } from '@/lib/logger';
import { createMetrics } from '@/observability/metrics';
import type { Metrics } from '@/observability/metrics';
import { createTracing } from '@/observability/tracing/tracing.runtime';
import { createPhase1Runtime } from '@/phase1/runtime';
import { createPhase2Runtime } from '@/phase2/runtime';
import { createIdempotencyRepository } from '@/repositories/idempotency.repository';
import { createPostgresRateLimitStore } from '@/repositories/rate-limit.repository';
import { createVoiceSessionRepository } from '@/repositories/voice-session.repository';
import { createSegmentBus } from '@/services/content/segment-bus';

import type { Pool } from 'pg';

/*
 * The API's composition, split from `server.ts` (which owns boot, the socket and shutdown):
 * every runtime built, the app composed from them, and the idle sweeper started.
 */

/** Everything the API serves, built from what boot proved: the runtimes, the app, the sweeper. */
export type Assembled = Readonly<{
  app: ReturnType<typeof createApp>;
  stopSweeper: () => void;
  /** X-04: flushed on shutdown, so the last spans of the process are not lost. */
  tracing: ReturnType<typeof createTracing>;
}>;

export async function assemble(input: {
  config: AppConfig;
  aiConfig: ReturnType<typeof loadAiConfig>;
  logger: Logger;
  ai: Awaited<ReturnType<typeof createAiRuntime>>;
  pool: Pool;
}): Promise<Assembled> {
  const { config, aiConfig, logger, ai, pool } = input;
  // One store for the process: the same instance the runtime writes to is the one `/metrics`
  // reads from, so a scrape sees the turns this machine actually served (X-04).
  const metrics = createMetrics();
  const tracing = createTracing(config.tracing, logger);
  const runtimeDeps = {
    ...createRuntimeDeps({ pool, ai, config, logger, metrics }),
    tracer: tracing.tracer,
  };
  const phase1 = await createPhase1Runtime(runtimeDeps);
  const voice = config.voice === undefined ? undefined : createPhase2Runtime(runtimeDeps, phase1);
  const identity = phase1.identity.routerDeps(voice?.consent);
  const app = composeApp({
    config,
    aiConfig,
    logger,
    ai,
    pool,
    phase1,
    identity,
    voice,
    metrics,
    tracer: tracing.tracer,
  });
  const stopSweeper = startIdleSweeper(phase1.identity.expiry, logger);
  return { app, stopSweeper, tracing };
}

/**
 * The app, and the two stores X-05 added to it.
 *
 * Extracted from `start` because that function is a sequence of boot steps and this is one of
 * them; inlining it pushed `start` past the length the standards allow, which is the rule
 * doing its job rather than an obstacle to route around.
 *
 * Both stores are Postgres-backed here and in-process nowhere: a deployment runs more than one
 * instance, and a rate limit or a replay record that only one of them can see is a promise the
 * others do not keep.
 */
function composeApp(
  input: Readonly<{
    config: AppConfig;
    aiConfig: ReturnType<typeof loadAiConfig>;
    logger: Logger;
    ai: Awaited<ReturnType<typeof createAiRuntime>>;
    pool: Pool;
    phase1: Awaited<ReturnType<typeof createPhase1Runtime>>;
    metrics: Metrics;
    tracer: Tracer;
    identity: ReturnType<Awaited<ReturnType<typeof createPhase1Runtime>>['identity']['routerDeps']>;
    voice: ReturnType<typeof createPhase2Runtime> | undefined;
  }>,
): ReturnType<typeof createApp> {
  const { config, logger, ai, pool, phase1, identity, voice } = input;
  const account = createAccountRuntime({
    pool,
    config,
    aiConfig: input.aiConfig,
    clock: systemClock,
    ids: uuidGenerator,
    logger,
  });
  return createApp({
    config,
    logger,
    clock: systemClock,
    ids: uuidGenerator,
    statusService: ai.status,
    metrics: input.metrics,
    tracer: input.tracer,
    rateLimitStore: createPostgresRateLimitStore(pool),
    idempotency: createIdempotencyRepository(pool),
    student: { ...phase1.student, entitle: account.billing.entitle },
    telemetry: phase1.telemetry,
    ...(identity === undefined ? {} : { identity: account.withParentGates(identity) }),
    ...account.routes(identity),
    ...(voice === undefined ? {} : { voice: voice.routes }),
  });
}

/**
 * P2H-12: a child who closes the tab sends no further request, so nothing would notice.
 *
 * The middleware ends an idle session the moment somebody asks with a stale cookie; this is
 * what ends the ones nobody ever asks about again. It is `unref`d, so it never holds the
 * process open, and it logs only counts.
 */
const IDLE_SWEEP_INTERVAL_MS = 5 * 60 * 1_000;

function startIdleSweeper(
  expiry: Readonly<{ sweep(): Promise<number> }>,
  logger: Logger,
): () => void {
  const timer = setInterval(() => {
    void expiry.sweep().then(
      (ended) => {
        if (ended > 0) logger.info({ ended }, 'Ended idle child sessions');
      },
      (error: unknown) => {
        logger.warn({ err: error }, 'Idle session sweep failed');
      },
    );
  }, IDLE_SWEEP_INTERVAL_MS);
  timer.unref();
  return () => {
    clearInterval(timer);
  };
}

function createRuntimeDeps(input: {
  pool: Pool;
  ai: Awaited<ReturnType<typeof createAiRuntime>>;
  config: ReturnType<typeof readConfigOrExit>;
  logger: Logger;
  metrics: Metrics;
}) {
  return {
    pool: input.pool,
    ai: input.ai.client,
    spend: input.ai.spend,
    config: input.config,
    ids: uuidGenerator,
    clock: systemClock,
    logger: input.logger,
    metrics: input.metrics,
    // P2H-07: one bus per process; a subscription lasts exactly as long as one request.
    gatedStreamer: input.ai.gatedStreamer,
    segments: createSegmentBus(),
    ...(input.config.voice === undefined
      ? {}
      : { closeVoiceSession: voiceSessionCloser(input.pool) }),
  };
}

function voiceSessionCloser(pool: Pool) {
  const sessions = createVoiceSessionRepository(pool);
  return async (sessionId: string, at: Date): Promise<void> => {
    await sessions.close(sessionId, at);
  };
}
