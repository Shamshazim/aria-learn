import { z } from 'zod';

/**
 * The billing slice of configuration (X-02, `dev-docs/decisions/pricing.md`).
 *
 * Its own module so `env.ts` composes it rather than grows it. Prices are Stripe price ids,
 * not amounts: changing a price is a Stripe change and a line in `pricing.md`, never a deploy.
 */
const booleanEnv = z
  .enum(['true', 'false'])
  .transform((value) => value === 'true')
  .or(z.boolean());

export const billingEnvSchema = z.object({
  /** Off until launch: with it off, every child is entitled and nothing calls Stripe. */
  BILLING_ENFORCED: booleanEnv.default(false),
  BILLING_TRIAL_DAYS: z.coerce.number().int().min(1).max(60).default(14),
  BILLING_GRACE_DAYS: z.coerce.number().int().min(0).max(30).default(7),
  BILLING_CHILD_LIMIT: z.coerce.number().int().min(1).max(10).default(3),
  /** P0-28: the card check for consent, in cents; refunded at once. Stripe's US minimum is 50. */
  CONSENT_CHECK_CENTS: z.coerce.number().int().min(50).max(500).default(50),
  /** Where Stripe sends a parent back to: the parent app's billing page. */
  BILLING_RETURN_URL: z.url().optional(),
  STRIPE_SECRET_KEY: z
    .string()
    .regex(/^(sk|rk)_(test|live)_[A-Za-z0-9]{8,}$/u)
    .optional(),
  STRIPE_WEBHOOK_SECRET: z
    .string()
    .regex(/^whsec_[A-Za-z0-9+/=]{8,}$/u)
    .optional(),
  STRIPE_PRICE_MONTHLY: z
    .string()
    .regex(/^price_[A-Za-z0-9]{4,}$/u)
    .optional(),
  STRIPE_PRICE_YEARLY: z
    .string()
    .regex(/^price_[A-Za-z0-9]{4,}$/u)
    .optional(),
});

export type BillingEnv = z.infer<typeof billingEnvSchema>;

export type StripeConfig = Readonly<{
  secretKey: string;
  webhookSecret: string;
  prices: Readonly<{ monthly: string; yearly: string }>;
  returnUrl: string;
  /** P0-28: the consent card check's amount, in cents. */
  consentCheckCents: number;
}>;

export type BillingConfig = Readonly<{
  enforced: boolean;
  trialDays: number;
  graceDays: number;
  childLimit: number;
  /** Absent where Stripe is not configured; checkout and webhooks then answer 503. */
  stripe: StripeConfig | undefined;
}>;

const STRIPE_KEYS = [
  'STRIPE_SECRET_KEY',
  'STRIPE_WEBHOOK_SECRET',
  'STRIPE_PRICE_MONTHLY',
  'STRIPE_PRICE_YEARLY',
  'BILLING_RETURN_URL',
] as const;

/** Enforcing billing with no way to pay would lock every family out on the first request. */
export function billingIssues(
  env: BillingEnv,
): readonly Readonly<{ path: string; message: string }>[] {
  const configured = STRIPE_KEYS.filter((key) => env[key] !== undefined).length;
  const issues: { path: string; message: string }[] = [];
  if (configured > 0 && configured < STRIPE_KEYS.length) {
    issues.push({
      path: 'STRIPE_SECRET_KEY',
      message: 'all Stripe and billing return settings must be supplied together',
    });
  }
  if (env.BILLING_ENFORCED && configured < STRIPE_KEYS.length) {
    issues.push({
      path: 'BILLING_ENFORCED',
      message: 'needs every Stripe setting, or no family could pay',
    });
  }
  return issues;
}

export function toBillingConfig(env: BillingEnv): BillingConfig {
  const stripe =
    env.STRIPE_SECRET_KEY === undefined ||
    env.STRIPE_WEBHOOK_SECRET === undefined ||
    env.STRIPE_PRICE_MONTHLY === undefined ||
    env.STRIPE_PRICE_YEARLY === undefined ||
    env.BILLING_RETURN_URL === undefined
      ? undefined
      : {
          secretKey: env.STRIPE_SECRET_KEY,
          webhookSecret: env.STRIPE_WEBHOOK_SECRET,
          prices: { monthly: env.STRIPE_PRICE_MONTHLY, yearly: env.STRIPE_PRICE_YEARLY },
          returnUrl: env.BILLING_RETURN_URL,
          consentCheckCents: env.CONSENT_CHECK_CENTS,
        };
  return {
    enforced: env.BILLING_ENFORCED,
    trialDays: env.BILLING_TRIAL_DAYS,
    graceDays: env.BILLING_GRACE_DAYS,
    childLimit: env.BILLING_CHILD_LIMIT,
    stripe,
  };
}
