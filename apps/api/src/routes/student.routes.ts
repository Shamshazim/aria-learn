import { Router } from 'express';

import type { ArrivalController } from '@/controllers/arrival.controller';
import type { SessionControllers } from '@/controllers/session.controller';
import { asyncHandler } from '@/middleware/async-handler';
import { validate } from '@/middleware/validate';
import { arrivalRequestSchema } from '@/schemas/arrival.schema';
import {
  createSessionRequestSchema,
  endSessionRequestSchema,
  sessionEngagementRequestSchema,
  sessionTurnRequestSchema,
} from '@/schemas/session.schema';
import { studentWritingRequestSchema } from '@/schemas/writing.schema';
import type { RateLimiter } from '@/types/rate-limit';

import type { RequestHandler } from 'express';

/**
 * X-05: the limit goes on after `authorize`, never before.
 *
 * Order is the whole point. Ahead of authentication the request has proved nothing, so every
 * child in a school would be billed to one anonymous bucket keyed by their shared address.
 * After it, `req.studentId` is set and each child spends their own.
 */
export function createStudentRouter(deps: {
  authorize: RequestHandler;
  limit: RateLimiter;
  /** X-05: makes a mutating route safe to send twice. See `middleware/idempotency`. */
  replay: RequestHandler;
  arrival: ArrivalController;
  sessions: SessionControllers;
  /**
   * X-02: whether the family's plan covers starting something now. On the arrival and on a new
   * session only — a session already under way finishes. Absent means billing is not wired.
   */
  entitle?: RequestHandler;
  /** P4-07: the writing coach. Absent where it is not wired. */
  writing?: RequestHandler;
}): Router {
  const router = Router();
  const entitle = deps.entitle ?? passThrough;
  router.use('/student', deps.authorize);
  router.post(
    '/student/arrival',
    deps.limit('session'),
    entitle,
    validate(arrivalRequestSchema, 'body'),
    asyncHandler(deps.arrival),
  );
  router.post(
    '/student/session',
    deps.limit('session'),
    entitle,
    deps.replay,
    validate(createSessionRequestSchema, 'body'),
    asyncHandler(deps.sessions.create),
  );
  router.get('/student/session/current', deps.limit('read'), asyncHandler(deps.sessions.current));
  router.post(
    '/student/session/end',
    deps.limit('session'),
    deps.replay,
    validate(endSessionRequestSchema, 'body'),
    asyncHandler(deps.sessions.end),
  );
  // The expensive one: every turn is a model call, so it has a budget of its own.
  router.post(
    '/student/session/turn',
    deps.limit('turn'),
    deps.replay,
    validate(sessionTurnRequestSchema, 'body'),
    asyncHandler(deps.sessions.turn),
  );
  // P3-05: a hidden tab or an idle child. Usually answered with nothing; never a model call.
  router.post(
    '/student/session/engagement',
    deps.limit('session'),
    deps.replay,
    validate(sessionEngagementRequestSchema, 'body'),
    asyncHandler(deps.sessions.engagement),
  );
  if (deps.writing !== undefined) mountWriting(router, { ...deps, writing: deps.writing });
  return router;
}

/** P4-07: a draft is a model call, so it spends from the turn budget. */
function mountWriting(
  router: Router,
  deps: Readonly<{ limit: RateLimiter; replay: RequestHandler; writing: RequestHandler }>,
): void {
  router.post(
    '/student/writing',
    deps.limit('turn'),
    deps.replay,
    validate(studentWritingRequestSchema, 'body'),
    asyncHandler(deps.writing),
  );
}

/** Where billing is not wired, starting something needs nothing beyond the child gate. */
const passThrough: RequestHandler = (_request, _response, next) => {
  next();
};
