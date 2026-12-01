import type { SubscriptionService } from '@/billing/subscription.service';
import { ChildLimitError } from '@/errors';

import type { NextFunction, Request, RequestHandler, Response } from 'express';

/**
 * X-02: a family's plan covers `child_limit` children (three, `pricing.md`). A parent at the
 * limit cannot add another; the children they have keep their access, because a limit that
 * locked out a child who was already learning would be a punishment, not a plan.
 *
 * Only while billing is enforced: until launch, a family can add as many children as before.
 */
export function requireChildRoom(deps: {
  subscriptions: SubscriptionService;
  childCount(parentId: string): Promise<number>;
  enforced: boolean;
}): RequestHandler {
  return (req: Request, _response: Response, next: NextFunction): void => {
    const parentId = req.parent?.id;
    if (!deps.enforced || parentId === undefined) {
      next();
      return;
    }
    void Promise.all([deps.subscriptions.statusFor(parentId), deps.childCount(parentId)]).then(
      ([{ subscription }, count]) => {
        next(
          count < subscription.childLimit
            ? undefined
            : new ChildLimitError(subscription.childLimit),
        );
      },
      next,
    );
  };
}
