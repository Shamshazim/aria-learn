import { requireParent } from '@/auth';
import type { ConsentCheckService } from '@/billing/consent-check.service';
import type { SubscriptionService } from '@/billing/subscription.service';
import { ServiceUnavailableError } from '@/errors';
import { checkoutRequestSchema } from '@/schemas/billing.schema';
import type { ApiResponse } from '@/types/http';

import type { Request, RequestHandler, Response } from 'express';

/**
 * The parent's side of billing, and the provider's webhook (X-02). Nothing here is reachable
 * from a child's session: the child app never sees a price.
 */
export type BillingControllers = Readonly<{
  status: RequestHandler;
  checkout: RequestHandler;
  portal: RequestHandler;
  webhook: RequestHandler;
  /** P0-28: Stripe's page for the 50¢ card check that verifies the parent. */
  consentCheck: RequestHandler;
}>;

type BillingStatus = Readonly<{
  plan: string;
  status: string;
  entitled: boolean;
  reason: string;
  childLimit: number;
  trialEndsAt: string | null;
  currentPeriodEnd: string | null;
  graceUntil: string | null;
  cancelsAtPeriodEnd: boolean;
}>;

export function createBillingControllers(deps: {
  subscriptions: SubscriptionService;
  consentCheck?: Pick<ConsentCheckService, 'start'>;
}): BillingControllers {
  return {
    consentCheck: async (request: Request, response: Response<ApiResponse<{ url: string }>>) => {
      if (deps.consentCheck === undefined) {
        throw new ServiceUnavailableError('consent card check is not configured');
      }
      const session = await deps.consentCheck.start(requireParent(request).id);
      response.status(200).json({ data: { url: session.url } });
    },
    status: async (request: Request, response: Response<ApiResponse<BillingStatus>>) => {
      const { subscription, entitlement } = await deps.subscriptions.statusFor(
        requireParent(request).id,
      );
      response.status(200).json({
        data: {
          plan: subscription.plan,
          status: subscription.status,
          entitled: entitlement.entitled,
          reason: entitlement.reason,
          childLimit: subscription.childLimit,
          trialEndsAt: subscription.trialEndsAt?.toISOString() ?? null,
          currentPeriodEnd: subscription.currentPeriodEnd?.toISOString() ?? null,
          graceUntil: entitlement.graceUntil?.toISOString() ?? null,
          cancelsAtPeriodEnd: subscription.canceledAt !== null && subscription.status === 'active',
        },
      });
    },
    checkout: async (request: Request, response: Response<ApiResponse<{ url: string }>>) => {
      const body = checkoutRequestSchema.parse(request.validated?.body);
      const session = await deps.subscriptions.checkout(requireParent(request).id, body.plan);
      response.status(200).json({ data: { url: session.url } });
    },
    portal: async (request: Request, response: Response<ApiResponse<{ url: string }>>) => {
      const session = await deps.subscriptions.portal(requireParent(request).id);
      response.status(200).json({ data: { url: session.url } });
    },
    webhook: async (request: Request, response: Response<ApiResponse<{ received: true }>>) => {
      const raw = request.validated?.body;
      const signature = request.headers['stripe-signature'];
      await deps.subscriptions.handleWebhook(
        Buffer.isBuffer(raw) ? raw : Buffer.alloc(0),
        typeof signature === 'string' ? signature : null,
      );
      // 200 for every verified event, applied or not: a provider retries anything else, and a
      // replay or an event kind billing ignores is not a failure to retry.
      response.status(200).json({ data: { received: true } });
    },
  };
}
