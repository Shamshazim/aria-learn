# Visual baseline

Run `npm run e2e:baseline -w @aria/web` to verify the checked-in baseline.
For an intended visual change, run it once with `-- --update-snapshots`.
Inspect every changed PNG at tablet and laptop sizes before committing it.
State the visual reason in the commit or PR; never update snapshots to hide a failure.
Run the command again without the update flag and require a clean pass.

# Devices and accessibility (X-03)

`npm run e2e -w @aria/web -- devices a11y` runs the device projects (iPad WebKit, Chromebook,
Android tablet) and the twelve-screen accessibility checks. WebKit needs a one-time
`npx playwright install webkit`. If something else is already on port 4173, set `E2E_PORT`.
During tests, `/api` is forwarded to a closed port, so any call a test does not intercept fails,
the same as in CI. The device matrix is `dev-docs/qa/device-matrix.md`, and the hardware
checklist is `manual/voice-device-script.md`.
