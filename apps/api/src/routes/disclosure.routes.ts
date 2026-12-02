import { Router } from 'express';

import type { DisclosureControllers } from '@/controllers/disclosure.controller';
import { asyncHandler } from '@/middleware/async-handler';
import { validate } from '@/middleware/validate';
import { acceptDisclosureSchema } from '@/schemas/disclosure.schema';
import type { RateLimiter } from '@/types/rate-limit';

import type { RequestHandler } from 'express';

/** X-02: the cloud disclosure a parent reads and accepts before adding a child. */
export function createDisclosureRouter(deps: {
  parentAuth: RequestHandler;
  limit: RateLimiter;
  replay: RequestHandler;
  controllers: DisclosureControllers;
}): Router {
  const router = Router();
  router.use('/parent/disclosure', deps.parentAuth, deps.limit('mutation'));
  router.get('/parent/disclosure', asyncHandler(deps.controllers.status));
  router.post(
    '/parent/disclosure/accept',
    deps.replay,
    validate(acceptDisclosureSchema, 'body'),
    asyncHandler(deps.controllers.accept),
  );
  return router;
}
