import { AxeBuilder } from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { z } from 'zod';

import { PROFILES, setupSessionRoutes } from './fixtures/http-session';
import { E2E_CHILD, signedInChild } from './fixtures/signed-in';

/**
 * X-02 in a browser: a grown-up reads and accepts the cloud disclosure before adding a child,
 * sees their plan, and is sent to Stripe for a plan. Supabase, our API and Stripe's page are
 * all intercepted; what is under test is the parent screens' own sequencing.
 */
const DISCLOSURE = {
  version: 'cd-0123456789ab',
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

const TRIAL = {
  plan: 'trial',
  status: 'trialing',
  entitled: true,
  reason: 'trial',
  childLimit: 3,
  trialEndsAt: '2099-01-01T10:00:00.000Z',
  currentPeriodEnd: null,
  graceUntil: null,
  cancelsAtPeriodEnd: false,
};

const json = (data: unknown) => ({
  status: 200,
  contentType: 'application/json',
  body: JSON.stringify({ data }),
});

async function signedInParent(
  page: Page,
  options: Readonly<{ consented?: boolean; disclosureAccepted?: boolean }> = {},
): Promise<{ accepted(): boolean }> {
  let accepted = options.disclosureAccepted === true;
  // P0-28: consent is listed, never granted, by the parent's own requests.
  await page.route('**/api/v1/parent/consent', (route) =>
    route.fulfill(
      json(
        options.consented === true ? [{ id: 'c-1', method: 'credit_card', withdrawnAt: null }] : [],
      ),
    ),
  );
  await page.route('**/api/v1/parent/consent/card-check', (route) =>
    route.fulfill(json({ url: 'https://checkout.stripe.test/consent' })),
  );
  await page.route('**/auth/v1/token**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        access_token: 'parent-access-token',
        refresh_token: 'parent-refresh-token',
        expires_in: 3_600,
      }),
    }),
  );
  await page.route('**/api/v1/auth/child/refresh', (route) =>
    route.fulfill({
      status: 401,
      contentType: 'application/json',
      body: JSON.stringify({ error: { code: 'UNAUTHORIZED', message: 'Please sign in again.' } }),
    }),
  );
  await page.route('**/api/v1/parent/children', (route) =>
    route.fulfill(json({ children: [E2E_CHILD] })),
  );
  await page.route('**/api/v1/parent/disclosure', (route) =>
    route.fulfill(json({ ...DISCLOSURE, accepted })),
  );
  await page.route('**/api/v1/parent/disclosure/accept', (route) => {
    const body = z.object({ version: z.string() }).parse(route.request().postDataJSON());
    accepted = body.version === DISCLOSURE.version;
    return route.fulfill(json({ accepted: true, version: DISCLOSURE.version }));
  });
  await page.route('**/api/v1/parent/billing', (route) => route.fulfill(json(TRIAL)));
  await page.route('**/api/v1/parent/billing/checkout', (route) =>
    route.fulfill(json({ url: 'https://checkout.stripe.test/c/1' })),
  );
  await page.route('https://checkout.stripe.test/**', (route) =>
    route.fulfill({ status: 200, contentType: 'text/html', body: '<h1>Stripe checkout</h1>' }),
  );
  await page.goto('/parent');
  await page.getByLabel('Email').fill('grown.up@example.test');
  await page.getByLabel('Password').fill('hunter2');
  await page.getByRole('button', { name: 'Sign in' }).click();
  // Signing in lands on the picker; the grown-ups' screen is one link away.
  await page.getByRole('link', { name: 'Grown-ups' }).click();
  return { accepted: () => accepted };
}

test('the disclosure comes before adding a child, and must be read to be accepted', async ({
  page,
}) => {
  const state = await signedInParent(page);

  const disclosure = page.getByRole('region', { name: /what Aria shares/u });
  await expect(disclosure).toBeVisible();
  await expect(disclosure).toContainText('Nothing about your child');
  await expect(page.getByRole('button', { name: 'Add child' })).toHaveCount(0);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

  const proceed = page.getByRole('button', { name: 'Continue' });
  await expect(proceed).toBeDisabled();
  await page.getByRole('checkbox', { name: /I have read this/u }).check();
  await proceed.click();

  await expect(disclosure).toHaveCount(0);
  expect(state.accepted()).toBe(true);
  await expect(page.getByRole('region', { name: 'Your plan' })).toContainText('Free trial');

  // P0-28 next: still no form, until the grown-up has been verified by card.
  const consent = page.getByRole('region', { name: /grown-up/u });
  await expect(consent).toContainText('refunded straight away');
  await expect(page.getByRole('button', { name: 'Add child' })).toHaveCount(0);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.getByRole('button', { name: 'Confirm with a card' }).click();
  await expect(page).toHaveURL('https://checkout.stripe.test/consent');
});

test('a verified grown-up who accepted the disclosure can add a child', async ({ page }) => {
  await signedInParent(page, { consented: true, disclosureAccepted: true });

  await expect(page.getByRole('button', { name: 'Add child' })).toBeVisible();
  await expect(page.getByRole('region', { name: /grown-up/u })).toHaveCount(0);
});

test('the billing page offers both plans and sends the grown-up to Stripe', async ({ page }) => {
  await signedInParent(page);
  await page.getByRole('link', { name: 'Plan and billing' }).click();

  await expect(page.getByText('$12.99 a month')).toBeVisible();
  await expect(page.getByText('$99 a year')).toBeVisible();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.getByRole('button', { name: 'Choose yearly' }).click();

  await expect(page).toHaveURL('https://checkout.stripe.test/c/1');
});

test('a child whose family cannot start a session is told "not now", calmly', async ({ page }) => {
  await setupSessionRoutes(page, PROFILES[1] ?? { band: 'middle', grade: '4' });
  // Registered after the scripted routes, so it wins: the family's plan does not cover a session.
  await page.route('**/api/v1/student/session', (route) =>
    route.fulfill({
      status: 402,
      contentType: 'application/json',
      body: JSON.stringify({
        error: { code: 'PAYMENT_REQUIRED', message: 'Your Aria plan needs attention.' },
      }),
    }),
  );
  await signedInChild(page);
  await page.goto('/session/4/math');

  const notice = page.getByRole('status').filter({ hasText: /available right now/u });
  await expect(notice).toHaveText("Aria isn't available right now. A grown-up can help.");
  await expect(page.locator('body')).not.toContainText(/\$|plan needs|price|trial|internet/iu);
});
