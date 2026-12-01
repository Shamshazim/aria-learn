import { expect, test } from '@playwright/test';

import { countRealtimeRequests, withMicrophoneDenied, withoutWebRtc } from '../fixtures/device';
import { PROFILES, setupSessionRoutes } from '../fixtures/http-session';
import { signedInChild } from '../fixtures/signed-in';

/**
 * X-03: a device that cannot do voice reaches the one calm fallback, says why once, and the
 * question is still answered by tapping. Run on the WebKit iPad, the Chromebook and the
 * Android tablet projects (`playwright.config.ts`).
 *
 * The third fallback, sound blocked until a gesture, happens inside a connected voice room,
 * which needs LiveKit; it is covered by `useVoiceActions.test.tsx` and the manual script.
 */
for (const profile of PROFILES) {
  test(`${profile.band}: no WebRTC reaches the fallback, never asks for a room, and taps still answer`, async ({
    page,
  }) => {
    await withoutWebRtc(page);
    const realtime = countRealtimeRequests(page);
    await setupSessionRoutes(page, profile, { realtime: 503 });
    await signedInChild(page);
    await page.goto(`/session/${profile.grade}/math?voice=1`);
    await page.getByText('What is four plus three?').waitFor();

    const fallback = page.locator('.device-fallback');
    await expect(fallback).toHaveAttribute('data-blocker', 'no-webrtc');
    await expect(fallback).toContainText('Taps and typing work just the same.');
    await expect(fallback).not.toContainText(/tap (on )?aria|click/iu);
    await expect(
      page.getByRole('main').getByRole('button', { name: 'Talk to Aria' }),
    ).toBeDisabled();
    expect(realtime()).toBe(0);

    await page.getByRole('main').getByRole('button', { name: '6', exact: true }).click();
    await page.getByText('Start at four and count on three.').waitFor();
  });

  test(`${profile.band}: a microphone already refused reaches the fallback with a grown-up's next step`, async ({
    page,
  }) => {
    await withMicrophoneDenied(page);
    await setupSessionRoutes(page, profile, { realtime: 503 });
    await signedInChild(page);
    await page.goto(`/session/${profile.grade}/math?voice=1`);
    await page.getByText('What is four plus three?').waitFor();

    const fallback = page.locator('.device-fallback');
    await expect(fallback).toHaveAttribute('data-blocker', 'mic-denied');
    await expect(fallback).toContainText('administrator');
    await page.getByRole('main').getByRole('button', { name: '6', exact: true }).click();
    await page.getByText('Start at four and count on three.').waitFor();
  });

  test(`${profile.band}: a capable device without consent is not mistaken for a blocked one`, async ({
    page,
  }) => {
    const realtime = countRealtimeRequests(page);
    await setupSessionRoutes(page, profile, { realtime: 403 });
    await signedInChild(page);
    await page.goto(`/session/${profile.grade}/math?voice=1`);
    await page.getByText('What is four plus three?').waitFor();

    await expect(page.getByText('A parent needs to turn on voice.')).toBeVisible();
    // The counter the no-WebRTC test relies on does see a real negotiation.
    expect(realtime()).toBeGreaterThan(0);
    await expect(page.locator('.device-fallback')).toHaveCount(0);
  });

  test(`${profile.band}: turning the device mid-session reflows without losing the question`, async ({
    page,
  }) => {
    await setupSessionRoutes(page, profile);
    await signedInChild(page);
    await page.goto(`/session/${profile.grade}/math`);
    await page.getByText('What is four plus three?').waitFor();
    const size = page.viewportSize() ?? { width: 820, height: 1180 };

    await page.setViewportSize({ width: size.height, height: size.width });
    await expect(page.getByText('What is four plus three?')).toBeVisible();
    await page.setViewportSize(size);

    await page.getByRole('main').getByRole('button', { name: '6', exact: true }).click();
    await page.getByText('Start at four and count on three.').waitFor();
  });
}
