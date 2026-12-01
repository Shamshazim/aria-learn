# Visual baseline

Run `npm run e2e:baseline -w @aria/web` to verify the checked-in baseline.
For an intended visual change, run it once with `-- --update-snapshots`.
Inspect every changed PNG at tablet and laptop sizes before committing it.
State the visual reason in the commit or PR; never update snapshots to hide a failure.
Run the command again without the update flag and require a clean pass.

## One baseline per platform (X-03-F1)

Fonts and emoji render differently on macOS and Linux, so the snapshots are kept per platform:
`snapshots/darwin/` for local runs on a Mac, and `snapshots/linux/` for CI. CI runs the suite
inside `mcr.microsoft.com/playwright:v1.62.1-noble` (the `e2e` job in `ci.yml`). Record the
Linux set in that same image, on x86-64 like the CI runners, so that it compares like with like:

```bash
docker run --rm --platform linux/amd64 --ipc=host -v "$PWD":/src:ro -v "$PWD/.cache/linux-snapshots":/out \
  mcr.microsoft.com/playwright:v1.62.1-noble bash -c '
    mkdir /work && cd /src && tar --exclude="*/node_modules" --exclude=./node_modules --exclude=./.git --exclude=./legacy -cf - . | (cd /work && tar -xf -)
    cd /work && npm ci && cd apps/web && npx playwright test baseline --update-snapshots && cp -r e2e/snapshots/linux /out/'
```

Run it from the repo root. The repo is copied in rather than used in place, because the
container needs its own Linux `node_modules`. Copy `.cache/linux-snapshots/linux` over
`apps/web/e2e/snapshots/linux`, and review those images the same way. Update both platforms in
the same change, and keep the image tag equal to the locked `@playwright/test` version.

The class-picker baseline answers the arrival call from `fixtures/arrival.ts`, and masks the
development-only grade switcher. During tests `/api` is forwarded to a closed port, so no
picture depends on an API that happens to be running.

# Devices and accessibility (X-03)

`npm run e2e -w @aria/web -- devices a11y` runs the device projects (iPad WebKit, Chromebook,
Android tablet) and the twelve-screen accessibility checks. WebKit needs a one-time
`npx playwright install webkit`. If something else is already on port 4173, set `E2E_PORT`.
During tests, `/api` is forwarded to a closed port, so any call a test does not intercept fails,
the same as in CI. The device matrix is `dev-docs/qa/device-matrix.md`, and the hardware
checklist is `manual/voice-device-script.md`.
