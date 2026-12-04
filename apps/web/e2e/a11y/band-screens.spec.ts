import { AxeBuilder } from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

import { BAND_SCREENS, minimumTarget } from '../fixtures/band-screens';
import { PROFILES, setupSessionRoutes } from '../fixtures/http-session';
import { signedInChild } from '../fixtures/signed-in';

/**
 * X-03: WCAG 2.2 AA on all twelve band screens, as axe can judge it, plus the three rules axe
 * cannot: tap target size, motion that turns off, and nothing clipped at 320 CSS px (the width
 * a 1280 px laptop has at 400% zoom, and narrower than any tablet at 200%).
 */
const WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const CONTROLS = 'button, a[href], input, select, textarea, [role="button"]';

test.beforeEach(async ({ page }) => page.emulateMedia({ reducedMotion: 'reduce' }));

for (const screen of BAND_SCREENS) {
  const label = `${screen.band} ${screen.name}`;

  test(`${label}: no serious or critical accessibility violation`, async ({ page }) => {
    await screen.open(page);
    const results = await new AxeBuilder({ page }).withTags(WCAG).analyze();
    const blocking = results.violations
      .filter((violation) => violation.impact === 'serious' || violation.impact === 'critical')
      .map(
        (violation) =>
          `${violation.id}: ${violation.nodes.map((node) => node.target.join(' ')).join(', ')}`,
      );

    expect(blocking).toEqual([]);
  });

  test(`${label}: every control is at least ${String(minimumTarget(screen.band))} px square`, async ({
    page,
  }) => {
    await screen.open(page);
    const minimum = minimumTarget(screen.band);
    const small = await page.locator(CONTROLS).evaluateAll(
      (elements, size) =>
        elements.flatMap((element) => {
          const box = element.getBoundingClientRect();
          const style = getComputedStyle(element);
          const hidden =
            box.width === 0 || style.visibility === 'hidden' || style.display === 'none';
          // A visually hidden control (an off-screen label's input) is not a tap target.
          const offscreen = box.width <= 1 && box.height <= 1;
          if (hidden || offscreen) return [];
          if (box.width >= size && box.height >= size) return [];
          const name = element.getAttribute('aria-label') ?? element.textContent.trim();
          return [
            `${element.tagName.toLowerCase()} "${name.slice(0, 30)}" ${String(Math.round(box.width))}×${String(Math.round(box.height))}`,
          ];
        }),
      minimum,
    );

    expect(small).toEqual([]);
  });

  test(`${label}: reduced motion leaves nothing animating`, async ({ page }) => {
    await screen.open(page);
    const moving = await page.evaluate(() =>
      [...document.querySelectorAll('*')].flatMap((element) => {
        const style = getComputedStyle(element);
        const seconds = (value: string) =>
          Math.max(
            ...value
              .split(',')
              .map((part) => Number.parseFloat(part) * (part.trim().endsWith('ms') ? 0.001 : 1)),
          );
        const animated = style.animationName !== 'none' && seconds(style.animationDuration) > 0.01;
        const transitioned = seconds(style.transitionDuration) > 0.01;
        return animated || transitioned ? [element.getAttribute('class') ?? element.tagName] : [];
      }),
    );

    expect(moving).toEqual([]);
  });
}

for (const screen of BAND_SCREENS.filter(
  (item) => item.name === 'first' || item.name === 'device-fallback',
)) {
  test(`${screen.band} ${screen.name}: nothing is clipped or scrolls sideways at 320 px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await screen.open(page);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth);
    const clipped = await page.locator('button, input, select, textarea').evaluateAll((elements) =>
      elements.flatMap((element) => {
        const box = element.getBoundingClientRect();
        if (box.width === 0 || (box.width <= 1 && box.height <= 1)) return [];
        return box.left < 0 || box.right > 320
          ? [element.textContent.trim() || element.tagName]
          : [];
      }),
    );

    expect(overflow).toBeLessThanOrEqual(320);
    expect(clipped).toEqual([]);
  });
}

/** The two notices that stay on screen for a whole session: no consent, and no voice device. */
const NOTICES = PROFILES.flatMap((profile) => [
  {
    label: `${profile.band} consent notice`,
    open: async (page: Page) => {
      await signedInChild(page);
      await setupSessionRoutes(page, profile, { realtime: 403 });
      await page.goto(`/session/${profile.grade}/math?voice=1`);
      await page.getByText('A parent needs to turn on voice.').waitFor();
    },
  },
  ...BAND_SCREENS.filter(
    (item) => item.band === profile.band && item.name === 'device-fallback',
  ).map((screen) => ({ label: `${profile.band} device-fallback`, open: screen.open })),
]);

for (const notice of NOTICES) {
  for (const width of [320, 820]) {
    test(`${notice.label}: covers no control at ${String(width)} px, wherever it is scrolled to`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 640 });
      await notice.open(page);
      const controls = page.locator('main :is(button, input, a[href])');
      const covered: string[] = [];
      for (const control of await controls.all()) {
        if (!(await control.isVisible())) continue;
        // Bottom of the viewport is where a floating bar sits, so look at each control there.
        await control.evaluate((element) => {
          element.scrollIntoView({ block: 'end' });
        });
        const overlaps = await control.evaluate((element) => {
          const box = element.getBoundingClientRect();
          const bar = document.querySelector('.voice-controls--notice')?.getBoundingClientRect();
          return (
            bar !== undefined &&
            box.left < bar.right &&
            box.right > bar.left &&
            box.top < bar.bottom &&
            box.bottom > bar.top
          );
        });
        if (overlaps) covered.push((await control.textContent()) ?? 'control');
      }

      expect(covered).toEqual([]);
    });
  }
}
