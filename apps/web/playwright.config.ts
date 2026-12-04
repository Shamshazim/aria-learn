import { defineConfig, devices } from '@playwright/test';

/**
 * X-03: the Tier 1 device projects (`dev-docs/qa/device-matrix.md`). They run the device
 * specs only; the baseline and every other spec stay on the two desktop-Chromium sizes, whose
 * snapshots are the visual baseline.
 */
const DEVICE_SPECS = 'devices/**/*.spec.ts';

/** Overridable so a run is not captured by something else already listening on the default. */
const PORT = process.env.E2E_PORT ?? '4173';

export default defineConfig({
  testDir: './e2e',
  outputDir: '../../.cache/playwright',
  // Per platform: font and emoji rendering differ between macOS and the Linux CI image, so one
  // picture cannot be right on both. `linux` is recorded in the Playwright image CI runs in.
  snapshotPathTemplate: '{testDir}/snapshots/{platform}/{projectName}/{arg}{ext}',
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: 'line',
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    colorScheme: 'light',
    locale: 'en-US',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'tablet',
      testIgnore: DEVICE_SPECS,
      use: { viewport: { width: 820, height: 1180 } },
    },
    {
      name: 'laptop',
      testIgnore: DEVICE_SPECS,
      use: { viewport: { width: 1440, height: 900 } },
    },
    // iPad Safari: WebKit with the iPad's touch, viewport and user agent.
    { name: 'ipad-webkit', testMatch: DEVICE_SPECS, use: { ...devices['iPad (gen 7)'] } },
    // A school Chromebook: desktop Chrome at the common 1366×768 panel, with a touch screen.
    {
      name: 'chromebook',
      testMatch: DEVICE_SPECS,
      use: { ...devices['Desktop Chrome'], viewport: { width: 1366, height: 768 }, hasTouch: true },
    },
    // An Android tablet in Chrome.
    { name: 'android-tablet', testMatch: DEVICE_SPECS, use: { ...devices['Galaxy Tab S4'] } },
  ],
  webServer: {
    // P2H-12: a Supabase project has to be configured for the sign-in screen to exist at all.
    // The values are fictional and every call to them is intercepted by the tests.
    env: {
      VITE_SUPABASE_URL: 'https://project.supabase.test',
      VITE_SUPABASE_ANON_KEY: 'anon-key-for-tests',
      // Port 9 (discard) is closed: an unintercepted API call fails here as it does in CI,
      // instead of reaching whatever API a developer has running on :3000.
      ARIA_API_PROXY: 'http://127.0.0.1:9',
    },
    command: `npm run dev -- --host 127.0.0.1 --port ${PORT} --strictPort`,
    url: `http://127.0.0.1:${PORT}`,
    reuseExistingServer: !process.env.CI,
  },
});
