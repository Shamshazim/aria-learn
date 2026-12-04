import { raw, Router } from 'express';

import type { BillingControllers } from '@/controllers/billing.controller';
import { asyncHandler } from '@/middleware/async-handler';
import { validate } from '@/middleware/validate';
import { checkoutRequestSchema, webhookBodySchema } from '@/schemas/billing.schema';
import { noBodySchema } from '@/schemas/common.schema';
import type { RateLimiter } from '@/types/rate-limit';

import type { RequestHandler } from 'express';

/** X-02: the path `app.ts` leaves to `express.raw`, so the signature is checked on exact bytes. */
export const BILLING_WEBHOOK_PATH = '/billing/webhook';

/**
 * Billing (X-02). The parent routes sit behind the parent gate and its limit; the webhook sits
 * behind nothing but the provider's signature, which the service checks before anything else.
 */
export function createBillingRouter(deps: {
  parentAuth: RequestHandler;
  limit: RateLimiter;
  replay: RequestHandler;
  controllers: BillingControllers;
}): Router {
  const router = Router();
  router.use('/parent/billing', deps.parentAuth, deps.limit('mutation'));
  router.get('/parent/billing', asyncHandler(deps.controllers.status));
  router.post(
    '/parent/billing/checkout',
    deps.replay,
    validate(checkoutRequestSchema, 'body'),
    asyncHandler(deps.controllers.checkout),
  );
  router.post(
    '/parent/billing/portal',
    deps.replay,
    validate(noBodySchema, 'body'),
    asyncHandler(deps.controllers.portal),
  );
  // P0-28: consent is verified by card, through Stripe. The route only starts the check; the
  // consent itself is recorded by the verified webhook, never by this request.
  router.post(
    '/parent/consent/card-check',
    deps.parentAuth,
    deps.limit('mutation'),
    deps.replay,
    validate(noBodySchema, 'body'),
    asyncHandler(deps.controllers.consentCheck),
  );
  router.post(
    BILLING_WEBHOOK_PATH,
    raw({ type: 'application/json', limit: '256kb' }),
    validate(webhookBodySchema, 'body'),
    asyncHandler(deps.controllers.webhook),
  );
  return router;
}
