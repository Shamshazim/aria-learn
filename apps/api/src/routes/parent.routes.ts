import { Router } from 'express';

import type { MemoryCorrectionControllers } from '@/controllers/parent/memory-correction.controller';
import type { ParentAccessControllers } from '@/controllers/parent-access.controller';
import type { ParentControllers } from '@/controllers/parent.controller';
import { asyncHandler } from '@/middleware/async-handler';
import { validate } from '@/middleware/validate';
import { noBodySchema } from '@/schemas/common.schema';
import { memoryCorrectionRequestSchema } from '@/schemas/parent/memory-correction.schema';
import { createDeviceSchema, deviceParamsSchema } from '@/schemas/parent-access.schema';
import {
  childParamsSchema,
  createChildRequestSchema,
  parentVoiceConsentSchema,
  updateChildRequestSchema,
} from '@/schemas/parent.schema';
import type { RateLimiter } from '@/types/rate-limit';

import type { RequestHandler } from 'express';

/**
 * The parent app's surface (P2H-12). Wiring only.
 *
 * `router.use` puts the parent gate in front of the whole prefix rather than on each route,
 * so a route added below cannot be added without it — the failure mode this ticket exists to
 * remove is a route that quietly has no authentication at all.
 */
export function createParentRouter(
  deps: Readonly<{
    parentAuth: RequestHandler;
    limit: RateLimiter;
    /** X-05: makes a mutating route safe to send twice. See `middleware/idempotency`. */
    replay: RequestHandler;
    controller: ParentControllers;
    /** P0-28: consent, devices, erasure and sign-out. Absent where they are not configured. */
    access?: ParentAccessControllers;
    /** P3-06: correcting what Aria remembers about a child. */
    memory?: MemoryCorrectionControllers;
    /**
     * X-02: run before a child row is written — the cloud disclosure, then the plan's child
     * limit. Absent where neither is wired.
     */
    beforeAddChild?: readonly RequestHandler[];
  }>,
): Router {
  const router = Router();
  router.use('/parent', deps.parentAuth);
  // X-05: one limit for the whole prefix, after the gate, so a route added below cannot be
  // added without one. Reads and writes share the parent's `mutation` budget, which is set
  // well above what an app driven by a person can reach.
  router.use('/parent', deps.limit('mutation'));
  // Every write below, in one place: a route added later cannot be added without it.
  router.post('/parent/*splat', deps.replay);
  router.patch('/parent/*splat', deps.replay);
  router.delete('/parent/*splat', deps.replay);
  router.get('/parent/children', asyncHandler(deps.controller.listChildren));
  router.post(
    '/parent/children',
    ...(deps.beforeAddChild ?? []),
    validate(createChildRequestSchema, 'body'),
    asyncHandler(deps.controller.addChild),
  );
  router.patch(
    '/parent/children/:id',
    validate(childParamsSchema, 'params'),
    validate(updateChildRequestSchema, 'body'),
    asyncHandler(deps.controller.updateChild),
  );
  // Not under `/parent/children`: it is about the devices the family is signed in on, and it
  // names no child because it ends every one of them.
  router.post(
    '/parent/sessions/revoke',
    validate(noBodySchema, 'body'),
    asyncHandler(deps.controller.revokeSessions),
  );
  router.post(
    '/parent/children/:id/consent/voice',
    validate(childParamsSchema, 'params'),
    validate(parentVoiceConsentSchema, 'body'),
    asyncHandler(deps.controller.grantVoiceConsent),
  );
  if (deps.memory !== undefined) mountMemory(router, deps.memory);
  if (deps.access !== undefined) mountAccess(router, deps.access);
  return router;
}

/** P3-06: correcting what Aria remembers about a child. */
function mountMemory(router: Router, memory: MemoryCorrectionControllers): void {
  router.post(
    '/parent/children/:id/learner-memory/correct',
    validate(childParamsSchema, 'params'),
    validate(memoryCorrectionRequestSchema, 'body'),
    asyncHandler(memory.correct),
  );
}

/**
 * P0-28's additions, kept in their own function so the list above stays the P2H-12 surface
 * and this one is legible as the thing that was added to it.
 */
function mountAccess(router: Router, controller: ParentAccessControllers): void {
  // Consent first, because creating a child is refused without it.
  // Read only. Consent is written by the server when a card check clears, never by a request
  // that merely says it happened: a self-asserted consent is not verifiable consent.
  router.get('/parent/consent', asyncHandler(controller.listConsent));

  router.get('/parent/devices', asyncHandler(controller.listDevices));
  router.post(
    '/parent/devices',
    validate(createDeviceSchema, 'body'),
    asyncHandler(controller.createDevice),
  );
  router.delete(
    '/parent/devices/:id',
    validate(deviceParamsSchema, 'params'),
    validate(noBodySchema, 'body'),
    asyncHandler(controller.revokeDevice),
  );

  router.delete(
    '/parent/children/:id',
    validate(childParamsSchema, 'params'),
    validate(noBodySchema, 'body'),
    asyncHandler(controller.deleteChild),
  );
  // Not under `/parent/children`: it ends the account, and the children go with it.
  router.delete(
    '/parent/account',
    validate(noBodySchema, 'body'),
    asyncHandler(controller.deleteAccount),
  );

  // The parent's own sessions, as distinct from their children's — which
  // `/parent/sessions/revoke` above already ends.
  router.post(
    '/parent/sessions/sign-out-everywhere',
    validate(noBodySchema, 'body'),
    asyncHandler(controller.signOutEverywhere),
  );
}
