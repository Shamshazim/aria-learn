import type { Band } from '@aria/shared';

import { withoutWebRtc } from './device';
import { PROFILES, setupSessionRoutes } from './http-session';
import { answerWrong, BAND_ROUTES, finishSession } from './scripted-session';
import { signedInChild } from './signed-in';

import type { Page } from '@playwright/test';

/**
 * X-03: the twelve band screens — each band's first question, wrong answer, end card and
 * device fallback — reached the way a child reaches them, so the checks run on real states
 * rather than on a component in isolation.
 */
export type BandScreen = Readonly<{
  band: Band;
  name: 'first' | 'wrong' | 'end' | 'device-fallback';
  open(page: Page): Promise<void>;
}>;

const SCREENS = ['first', 'wrong', 'end', 'device-fallback'] as const;

export const BAND_SCREENS: readonly BandScreen[] = PROFILES.flatMap((profile) =>
  SCREENS.map((name) => ({ band: profile.band, name, open: opener(profile, name) })),
);

function opener(
  profile: (typeof PROFILES)[number],
  name: BandScreen['name'],
): (page: Page) => Promise<void> {
  return async (page) => {
    await signedInChild(page);
    if (name === 'device-fallback') {
      await withoutWebRtc(page);
      await setupSessionRoutes(page, profile, { realtime: 503 });
      await page.goto(`/session/${profile.grade}/math?voice=1`);
      await page.getByText('What is four plus three?').waitFor();
      await page.locator('.device-fallback').waitFor();
      return;
    }
    await page.goto(`${BAND_ROUTES[profile.band]}?scenario=first-visit`);
    await page.getByText('What is four plus three?').waitFor();
    if (name === 'wrong') await answerWrong(page);
    if (name === 'end') await finishSession(page);
  };
}

/** §X-03 tap target rule: 48 CSS px in the early band, 44 elsewhere. */
export function minimumTarget(band: Band): number {
  return band === 'early' ? 48 : 44;
}
