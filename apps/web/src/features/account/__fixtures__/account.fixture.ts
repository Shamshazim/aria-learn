import type {
  AccountApi,
  BillingStatus,
  CloudDisclosure,
} from '@/features/account/api/account.api';

/** X-02: a family's account as the API answers it, for the parent-screen tests. */
export const DISCLOSURE: CloudDisclosure = {
  version: 'cd-0123456789ab',
  accepted: false,
  vendors: [
    {
      name: 'Groq',
      role: 'Writes what Aria says and checks your child’s answers.',
      receives: 'The learning details listed below.',
      about: 'child',
    },
    {
      name: 'Stripe',
      role: 'Takes payment for your plan.',
      receives: 'Your payment details and email. Nothing about your child.',
      about: 'parent',
    },
  ],
  childData: [{ key: 'grade_band', label: 'Age range', description: 'A broad age range.' }],
};

export const TRIAL: BillingStatus = {
  plan: 'trial',
  status: 'trialing',
  entitled: true,
  reason: 'trial',
  childLimit: 3,
  trialEndsAt: '2026-12-15T10:00:00.000Z',
  currentPeriodEnd: null,
  graceUntil: null,
  cancelsAtPeriodEnd: false,
};

export function accountApi(overrides: Partial<AccountApi> = {}): AccountApi {
  return {
    disclosure: () => Promise.resolve(DISCLOSURE),
    acceptDisclosure: () => Promise.resolve(),
    billing: () => Promise.resolve(TRIAL),
    checkout: () => Promise.resolve('https://checkout.stripe.test/c/1'),
    portal: () => Promise.resolve('https://billing.stripe.test/p/1'),
    consented: () => Promise.resolve(false),
    startConsentCheck: () => Promise.resolve('https://checkout.stripe.test/consent'),
    ...overrides,
  };
}
