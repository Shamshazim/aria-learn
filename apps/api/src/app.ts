import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { json, type Express } from 'express';
import helmet from 'helmet';

import type { Tracer } from '@aria/shared';

import type { AppConfig } from '@/config';
import { createHealthController } from '@/controllers/health.controller';
import { createMetricsController } from '@/controllers/metrics.controller';
import { createStatusController } from '@/controllers/status.controller';
import type { Clock } from '@/lib/clock';
import type { IdGenerator } from '@/lib/ids';
import type { Logger } from '@/lib/logger';
import { errorHandler } from '@/middleware/error-handler';
import { notFound } from '@/middleware/not-found';
import { operatorOnly } from '@/middleware/operator-only';
import { requestId } from '@/middleware/request-id';
import { requestLogger } from '@/middleware/request-logger';
import type { Metrics } from '@/observability/metrics';
import { traceRequests } from '@/observability/tracing/request-trace';
import { API_PREFIX, createApiRouter } from '@/routes';
import type { RouterDeps } from '@/routes';
import { BILLING_WEBHOOK_PATH } from '@/routes/billing.routes';
import { createHealthService } from '@/services/health.service';
import type { StatusService } from '@/services/status.service';

import type { IncomingMessage } from 'node:http';

/**
 * The composition root: it wires dependencies and middleware, and contains no business logic.
 *
 * It exports the app without listening, which is what makes supertest possible —
 * `server.ts` owns the socket (CODE-STANDARDS §3.1).
 */
export type AppDeps = {
  config: AppConfig;
  logger: Logger;
  clock: Clock;
  ids: IdGenerator;
  statusService?: StatusService;
  /**
   * X-04: the process's metric store, exposed at `/metrics` behind the operator token.
   *
   * Absent means no scrape endpoint, which is right for every test and for a process nobody
   * is watching; the route appears only where there is something to serve from.
   */
  metrics?: Metrics;
  /**
   * X-05: where rate-limit buckets live. Absent keeps them in this process, which is right
   * for one instance and for every test; a deployment running several passes the Postgres
   * store so the configured limit means what it says across all of them.
   */
  rateLimitStore?: RouterDeps['rateLimitStore'];
  /** X-05: where a request that already happened is recorded, so a retry replays it. */
  idempotency?: RouterDeps['idempotency'];
  /** P2H-12: parent sign-in and the child picker. Absent where no project is configured. */
  identity?: RouterDeps['identity'];
  student?: RouterDeps['student'];
  /** X-02: billing. Absent where there is no parent app to pay through. */
  billing?: RouterDeps['billing'];
  /** X-02: the cloud disclosure, beside billing. */
  disclosure?: RouterDeps['disclosure'];
  /** X-04: one server span per request, continuing the caller's trace. */
  tracer?: Tracer;
  /** X-04: the client timing route, which needs the same child gate `student` is behind. */
  telemetry?: RouterDeps['telemetry'];
  voice?: RouterDeps['voice'];
};

export function createApp(deps: AppDeps): Express {
  const { config, logger, ids } = deps;
  const app = express();

  // Order matters. A request gets its id before anything can log it, and the error handler
  // is last so every layer above can throw into it.
  app.disable('x-powered-by');
  app.use(helmet());
  app.use(
    cors({
      origin: config.corsOrigins.length > 0 ? [...config.corsOrigins] : false,
      credentials: true,
    }),
  );
  // X-02: every JSON body is parsed here except the billing webhook's, whose signature is over
  // the exact bytes sent; its route reads them raw.
  app.use(json({ limit: config.jsonBodyLimit, type: parsedAsJson }));
  // P2H-12: the child session travels in a signed cookie. Without a secret nothing can be
  // signed, so `signedCookies` stays empty and every student route refuses — which is the
  // right behaviour for a deployment that has not been given one.
  app.use(cookieParser(config.auth?.childSessionSecret));
  app.use(requestId(ids));
  if (deps.tracer !== undefined) app.use(traceRequests(deps.tracer));
  app.use(requestLogger(logger));

  app.use(API_PREFIX, createApiRouter(routerDeps(deps)));

  app.use(notFound());
  app.use(errorHandler());

  return app;
}

/**
 * Which routers this deployment gets, from what it was given.
 *
 * Kept separate so `createApp` stays a list of middleware rather than a mix of wiring and
 * construction. Every entry is conditional because `exactOptionalPropertyTypes` makes an
 * absent key and an explicit `undefined` different things, and "this deployment has no parent
 * app" has to be the first of those.
 */
function routerDeps(deps: AppDeps): RouterDeps {
  const { config, statusService, metrics } = deps;
  return {
    healthController: buildHealthController(deps),
    ...(statusService === undefined || config.statusOperatorToken === undefined
      ? {}
      : {
          status: {
            controller: createStatusController(statusService),
            authorize: operatorOnly(config.statusOperatorToken),
            ...(metrics === undefined ? {} : { metrics: createMetricsController({ metrics }) }),
          },
        }),
    ...(deps.rateLimitStore === undefined ? {} : { rateLimitStore: deps.rateLimitStore }),
    ...(deps.idempotency === undefined ? {} : { idempotency: deps.idempotency }),
    ...(deps.identity === undefined ? {} : { identity: deps.identity }),
    ...(deps.student === undefined ? {} : { student: deps.student }),
    ...(deps.billing === undefined ? {} : { billing: deps.billing }),
    ...(deps.disclosure === undefined ? {} : { disclosure: deps.disclosure }),
    ...(deps.telemetry === undefined ? {} : { telemetry: deps.telemetry }),
    ...(deps.voice === undefined ? {} : { voice: deps.voice }),
  };
}

const WEBHOOK_URL = `${API_PREFIX}${BILLING_WEBHOOK_PATH}`;

function parsedAsJson(request: IncomingMessage): boolean {
  const path = (request.url ?? '').split('?')[0];
  const type = request.headers['content-type'] ?? '';
  return path !== WEBHOOK_URL && /^application\/json\b/iu.test(type);
}

function buildHealthController({ config, clock }: Pick<AppDeps, 'config' | 'clock'>) {
  return createHealthController(
    createHealthService({ clock, startedAt: clock.now(), version: config.version }),
  );
}
