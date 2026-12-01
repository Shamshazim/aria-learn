# X-03-F1 — The visual baseline is stale, and one browser spec fails on main

|           |                                   |
| --------- | --------------------------------- |
| **Phase** | Cross-cutting (finding from X-03) |
| **Track** | Frontend / QA                     |
| **Size**  | S                                 |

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
