import { AxeBuilder } from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

import type { Band, Grade } from '@aria/shared';

import { routeArrival } from './fixtures/arrival';
import { signedInChild } from './fixtures/signed-in';

const PROFILES: readonly Readonly<{ band: Band; grade: Grade }>[] = [
  { band: 'early', grade: '1' },
  { band: 'middle', grade: '4' },
  { band: 'senior', grade: '7' },
];

for (const profile of PROFILES) {
  test(`${profile.band} arrival is visible, accessible and age-appropriate`, async ({ page }) => {
    await routeArrival(page, profile);
    await signedInChild(page);
    await page.goto('/choose');
    await page.getByRole('heading', { name: 'Welcome back, Sam.' }).waitFor();
    await expect(page.getByRole('group', { name: /easy start/i })).toBeVisible();
    await expect(page.getByText('Aria suggests')).toBeVisible();
    await expect(page.locator('.aria-owl')).toHaveCount(profile.band === 'senior' ? 0 : 2);
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  });
}

test('choosing a class other than the recommendation stays a normal choice', async ({ page }) => {
  await routeArrival(page, { band: 'middle', grade: '4' });
  await signedInChild(page);
  await page.goto('/choose');
  await page.getByRole('heading', { name: 'Welcome back, Sam.' }).waitFor();
  await page.getByRole('link', { name: 'Writing Grade 4' }).click();
  await expect(page).toHaveURL(
    /\/session\/4\/writing\?voice=1&arrivalId=00000000-0000-4000-8000-000000000001/,
  );
});
