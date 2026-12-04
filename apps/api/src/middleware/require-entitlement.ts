import type { SubscriptionService } from '@/billing/subscription.service';
import { PaymentRequiredError } from '@/errors';

import type { NextFunction, Request, RequestHandler, Response } from 'express';

/**
 * X-02: whether this child's family may start something now — an arrival, a new session.
 *
 * Not on turns, ends or engagement inside an open session: "trial ends mid-session: the
 * current session finishes; the next arrival is unentitled". Decided on the server from the
 * child session's parent, every time; the client's idea of a plan is never asked.
 *
 * A request with no child session behind it (the development demo student) has no family to
 * bill, and passes.
 */
export function requireEntitlement(deps: { subscriptions: SubscriptionService }): RequestHandler {
  return (req: Request, _response: Response, next: NextFunction): void => {
    const parentId = req.childSession?.parentId;
    if (parentId === undefined) {
      next();
      return;
    }
    void deps.subscriptions.entitlementFor(parentId).then((entitlement) => {
      next(entitlement.entitled ? undefined : new PaymentRequiredError(entitlement.reason));
    }, next);
  };
}
