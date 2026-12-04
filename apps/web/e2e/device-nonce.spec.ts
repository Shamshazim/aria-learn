import { expect, test } from '@playwright/test';

import { childSession } from './fixtures/signed-in';

/**
 * X-05: the child session is bound to a nonce this browser keeps. The unit tests cannot show a
 * real browser keeping it, so this does: the same nonce on every request, across a reload.
 */
test('every request carries one nonce, kept across a reload', async ({ page }) => {
  const seen: string[] = [];
  await page.route('**/api/v1/auth/child/refresh', async (route) => {
    seen.push(route.request().headers()['x-aria-device-nonce'] ?? 'missing');
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ data: childSession() }),
    });
  });

  await page.goto('/choose');
  await expect.poll(() => seen.length).toBeGreaterThan(0);
  await page.reload();
  await expect.poll(() => seen.length).toBeGreaterThan(1);

  expect(seen[0]).toMatch(/^[A-Za-z0-9_-]{43}$/u);
  expect(new Set(seen).size).toBe(1);
});
