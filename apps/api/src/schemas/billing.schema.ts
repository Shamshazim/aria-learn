import { z } from 'zod';

/** X-02: a parent choosing a plan. The price comes from configuration, never from the client. */
export const checkoutRequestSchema = z.strictObject({ plan: z.enum(['monthly', 'yearly']) });

/**
 * The webhook body is bytes, not JSON, on purpose: the provider's signature is over the exact
 * bytes it sent, and the event is read field by field only after that signature checks out.
 * `app.ts` leaves this one path to `express.raw`, so `req.body` arrives as a Buffer.
 */
export const webhookBodySchema = z
  .instanceof(Buffer)
  .refine((body) => body.length > 0, 'empty webhook body');
