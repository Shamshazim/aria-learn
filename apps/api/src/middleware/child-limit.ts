import type { SubscriptionService } from '@/billing/subscription.service';

import type { NextFunction, Request, RequestHandler, Response } from 'express';

/**
 * X-02: a family's plan covers `child_limit` children (three, `pricing.md`). A parent at the
 * limit cannot add another; the children they have keep their access, because a limit that
 * locked out a child who was already learning would be a punishment, not a plan.
 *
 * This only reads the limit off the plan. Whether there is room is decided where the child is
 * written, in the same transaction as the insert (`children.service`): a count taken here and
 * an insert made later let two requests at once both see room for one more.
 *
 * Only while billing is enforced: until launch, a family can add as many children as before.
 */
export function resolveChildLimit(deps: {
  subscriptions: Pick<SubscriptionService, 'statusFor'>;
  enforced: boolean;
}): RequestHandler {
  return (req: Request, _response: Response, next: NextFunction): void => {
    const parentId = req.parent?.id;
    if (!deps.enforced || parentId === undefined) {
      next();
      return;
    }
    void deps.subscriptions.statusFor(parentId).then(({ subscription }) => {
      req.childLimit = subscription.childLimit;
      next();
    }, next);
  };
}

declare module 'express-serve-static-core' {
  // eslint-disable-next-line @typescript-eslint/consistent-type-definitions
  interface Request {
    /** X-02: how many children this family's plan covers; absent where none is enforced. */
    childLimit?: number;
  }
}
