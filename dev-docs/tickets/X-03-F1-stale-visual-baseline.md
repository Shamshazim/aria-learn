# X-03-F1 — The visual baseline is stale, and one browser spec fails on main

|           |                                   |
| --------- | --------------------------------- |
| **Phase** | Cross-cutting (finding from X-03) |
| **Track** | Frontend / QA                     |
| **Size**  | S                                 |

## Status

**Done, 2026-12-01,** on `fix/X-03-F1-visual-baseline`, pending review. It is stacked on X-03
part 1 (#50).

- **"End session" on the early tablet was a real bug, not a flaky test.** The "A parent needs to
  turn on voice" notice floated at the bottom of the screen and covered the button. Every voice
  notice now sits in the page rather than over it (`voice.css`). The overlap check in
  `a11y/band-screens.spec.ts` now scrolls each control to the bottom of the viewport, where a
  floating bar sits, and covers the consent notice as well as the device fallback. With the old
  floating rule put back, 24 of those checks fail, and so does `phase1-session`.
- **The class picker answers from a fixture.** `fixtures/arrival.ts` is shared with
  `arrival.spec.ts`. The development-only grade switcher (`1123df9`) is masked, because a child
  never sees it.
- **Re-recorded and reviewed.** Every one of the 20 images was compared side by side with its
  predecessor. The differences all trace to the commits listed above:
  - the child's name is Sam, not Mia, Noah or Sofia (`05cc01c`);
  - "Your turn" replaces "Aria is explaining" in a typed session, and "Skip this one" is new
    (`0289f06`, `1123df9`);
  - the early keypad and the choice buttons are shorter (`session-controls.css` in `0289f06` and
    `1123df9`; still over the X-03 tap minimum);
  - the class picker shows the fixture's arrival and classes;
  - the top-bar links are slightly taller (X-03).
- **One baseline per platform.** `snapshots/darwin/` is for local runs, and `snapshots/linux/`
  was recorded in the Playwright image on x86-64. CI's new `e2e` job runs the whole browser
  suite in that image, as its own job, so a red formatting step no longer hides it. The old
  baseline step is gone from the `check` job.
- **Verified on both platforms.** The whole browser suite passes, 226/226, on macOS, and in the
  CI image under x86-64 emulation (`CI=1`, so retries were on and none were needed). The
  baseline passes twice in a row on each.
- **The senior band uses `system-ui` by design,** so on Linux and on a Chromebook it renders in
  that system's font, which is lighter than on a Mac. The Linux snapshots record that. It is
  not a regression.
- **Four files** that failed CI's format check, and that nobody had local edits in, were
  formatted.

**Still red in CI, and not this ticket's to fix:**

- **The `check` job's formatting step.** Ten committed files are unformatted, and each one has
  uncommitted local work on the developer's machine, which is already formatted. Committing that
  work clears the step.
- **The 12 catalogue tests** after it. They fail until `apps/api/src/curriculum/catalogue/data/`
  is committed.

## Why

`npm run e2e:baseline -w @aria/web` fails all 20 screenshots on `main`. This was found while
building X-03, and the failure does not depend on X-03: it happens with X-03's stylesheet
switched off.

- **Stale.** The snapshots were last updated on 2026-08-28 (`142e3c5`). Seven commits since then
  changed the session screen: `a80990b`, `0289f06`, `34f8c75`, `1123df9`, `05cc01c`, `0800818`
  and `adf2c4c`. None of them updated the baseline.
- **Environment-dependent.** Vite forwarded `/api` to `localhost:3000`, so on a machine with the
  API running, any call a test did not intercept got real data (the demo student, a "DEV" badge,
  another grade). X-03 points the e2e web server at a closed port (`ARIA_API_PROXY`) so that
  cannot happen again. Even so, the class-picker baseline expects an arrival line ("Welcome back,
  Sam…") that the test never mocks. It shows "Hello! What shall we do today?" without an API.

**Also failing on `main`:** `e2e/phase1-session.spec.ts` › "early real HTTP source completes a
wrong-answer session", on the `tablet` project only. It failed 3 times out of 3 at `ec363bc` in
a clean worktree. "End session" never becomes clickable: Playwright reports it is not stable
after 30 s. The other five band/size combinations pass. Diagnose it with the baseline, because
both are e2e debt that a CI run of the browser suite would have caught.

## Scope

1. Make the class-picker baseline mock the arrival call, so its picture does not depend on an API.
2. Re-record the 20 snapshots.
3. Review every changed image against the commits listed above, at both sizes. The README's
   rule applies: the PR states the visual reason for each change.
4. Fix the early/tablet `phase1-session` failure.
5. Run the baseline and the browser suite in CI, so neither can go stale silently again.

## Acceptance

- `npm run e2e:baseline -w @aria/web` passes twice in a row, with and without an API on :3000.
- `npm run e2e -w @aria/web` passes in full.
- Each changed snapshot is named in the PR, with the commit that changed it.
