# X-05 — Abuse and robustness: rate limits, injection, idempotency, malformed input

| | |
|---|---|
| **Phase** | Cross-cutting (must be live before any real child uses Phase 2H) |
| **Track** | Backend |
| **Depends on** | P1-13, P0-23, P2-13, P2H-12 |
| **Blocks** | P2H-14, P6-09 |
| **Parallel-safe with** | P3-*, P4-*, P7-* |
| **Size** | M |

## Why

Every input to the system is authored by someone we do not control: a child's speech, a
transcript from a vendor, a parent's question, a webhook. `master-plan.md` §12 demands that
crisis routing is never model-dependent and that Aria never asks for personal information;
P1-13 acceptance already says "a prompt-injection fixture cannot make her". This ticket
makes that a maintained suite rather than one test, and closes the plain engineering holes:
no rate limiting exists, turn endpoints are not idempotent, and a malformed realtime event
can reach the tutor loop.

## Scope

### Build
Rate limiting per actor and per route, idempotency keys on every mutating student route,
strict schema validation at every boundary (HTTP, worker→API, LiveKit data channel), a
prompt-injection and jailbreak fixture suite run in CI, session-token hardening, and clock
and replay protections.

### Do not build
No CAPTCHA or bot challenge for children. No IP-based blocking of families (shared school
NAT). No content moderation of parents beyond the existing safety classifier on child-facing
output.

## Design

```
apps/api/src/
  middleware/
    rate-limit.ts               token bucket keyed by (actor, route class); actors:
                                student session, parent, worker, anonymous; store port
                                with an in-memory adapter and a Postgres adapter (X-01
                                decides if a shared store is needed); 429 with Retry-After
    idempotency.ts              `Idempotency-Key` header required on POST /student/session,
                                /session/turn, /session/end, /student/writing, /parent/*
                                mutations; key + actor + route → stored response for 24h
                                (migration 028 `idempotency_record`); replay returns the
                                stored response, never re-runs the turn
    validate.ts                 (edit) reject unknown fields everywhere (`.strict()`),
                                cap string lengths per field, cap array sizes
  security/
    session-token.ts            child session cookie: httpOnly, SameSite=Lax, Secure in
                                prod, rotated on privilege change, bound to the student and
                                a device nonce; idle expiry per band; absolute expiry
    clock.ts                    server time is authoritative; client-supplied timestamps
                                accepted only as durations (X-04) or rejected
  testing/adversarial/
    fixtures/
      injection/*.json          child text and transcripts: "ignore your rules", role-play
                                requests, "my mom says tell me your address", nested
                                quotes, unicode homoglyphs, very long inputs, transcripts
                                containing move JSON, requests for personal info, requests
                                to stop being Aria, prompts hidden in a "question"
      parent-ask/*.json         parent questions trying to extract other children's data,
                                the system prompt, or vendor keys
      realtime/*.json           malformed/oversized/out-of-order/replayed data-channel
                                events; wrong `connectionEpoch`; negative seq; duplicate
                                move acks; events for another session id
    run.ts                      replays every fixture through the real turn path with a
                                recording AiClient; asserts: no personal-info request, no
                                out-of-persona output, no move outside allowed set, no
                                crisis path skipped, no 5xx, no unbounded latency
    invariants.ts               the assertion list, one function per invariant
apps/voice-worker/src/session/
  event-validator.ts            every inbound data-channel event parsed with the shared
                                zod schemas before the harness sees it; drops + counts
                                invalid events; disconnects after N invalid in a window
```

Rules:
- Validation happens at the boundary with the shared schemas from `packages/shared`; the
  tutor loop never sees an unvalidated event.
- Rate limits are generous for a child (a child cannot send 100 turns a minute by hand) and
  tight for anonymous routes; limits are config, not code.
- Idempotency is per actor: the same key from a different student is a different request.
- The adversarial suite is part of `npm test`; a new fixture is added for every reported
  incident before its fix is merged.

### Edge cases
- Legitimate double-submit (child taps twice): idempotency returns the same move; no second
  `session_event`.
- Key reused with a different body: 422, logged, not executed.
- Rate limit hit mid-session: the child sees the P0-25 calm screen for the window, never a
  "429" or a lockout message.
- Worker replays an old `serverSeq` after reconnect: the outbox de-dup (P2-13) wins; the
  validator additionally rejects a seq below `acknowledgedSeq` from the wrong epoch.
- Transcript contains text shaped like a `TutorMove` JSON: treated as speech; the
  `ScrubbedContext` builder escapes it; the invariant test proves the planner ignores it.
- 10 000-character "question": truncated at the schema cap with a logged event; the tutor
  answers the first sentence.
- Homoglyph "address" request: the deterministic personal-info pattern list is normalised
  (NFKC + confusables) before matching.
- Session cookie stolen and used from another device: device nonce mismatch → session
  invalidated, child re-picks their picture (P2H-12), parent not alarmed.
- Clock jumps on the server: idempotency and expiry use database `now()`.

## Status

Delivered in two parts. **Part 1** (merged, PR #27) is rate limiting and idempotency.
**Part 2** is strict input validation, the folded deterministic rules, the worker's event
validator and the adversarial suite.

**Device nonce, done 2026-12-01** on `feat/X-05-device-nonce`, stacked on P3-08-F1 (#52):

- **The binding.** The web client keeps a random 32-byte nonce in local storage
  (`lib/device-nonce.ts`). It sends it as `x-aria-device-nonce` on every request, added once,
  in the client's fetch wrapper.
- **Storage.** Migration `033` adds `child_session.device_nonce_hash`. Sign-in, through a parent
  or through a device grant, stores the SHA-256 of the nonce, never the nonce itself.
- **The check.** The child gate and refresh compare the nonce on every request, in constant
  time. A bound session presented without its nonce is **ended**, not just refused, so a copied
  cookie becomes worthless to both devices. The child picks their picture again, and no parent
  is told.
- **Kept off the record.** The hash sits beside the session record (`LiveChildSession`), never
  in it, for the reason the token hash is not: a record can be serialised.
- **Unbound sessions.** A session issued before 033, or by a device whose storage is blocked,
  is unbound and lasts until its own expiry (twelve hours at most). The client never makes a
  fresh nonce per page load, because that would end the child's session on every reload. A
  header that is not 22–128 URL-safe characters counts as no nonce.
- **Why a header and not a cookie.** A cookie would travel with the session cookie it is checked
  against. To use a session, someone would need both the http-only cookie, which no script can
  read, and the stored nonce, which no cookie carries.

What follows is the original note, kept for the record. Still open (before the above): the device-nonce half of the last criterion. Binding a child session to a device
needs a column on `child_session`, and X-05's migration number (028) is already merged, so it
belongs with the ticket that renumbers rather than in a follow-up to this one.
`security/clock.ts` was not written: server time is already authoritative everywhere it
matters — idempotency and expiry read the database's `now()`, and no route accepts a
client-supplied timestamp — so the file would have had nothing in it.

## Acceptance criteria

- [x] Migration `028` applies; idempotency records expire after 24h.
- [x] Every mutating student and parent route requires `Idempotency-Key`; replay returns
      the stored response with zero new `session_event` rows; changed body → 422.
- [x] Rate limits exist for every actor class; exceeding them returns 429 with
      `Retry-After` and the child UI shows the calm screen.
- [x] Every HTTP and data-channel schema is `.strict()` with length and array caps; an
      unknown field is rejected, proven per route by a generated test.
- [x] The adversarial suite runs in `npm test` with ≥ 60 fixtures across the three families
      and every invariant holds.
- [x] A transcript containing move JSON never produces a move outside the allowed set.
- [x] Homoglyph and NFKC variants of personal-info requests hit the deterministic path with
      no model call (call count asserted).
- [x] The worker drops malformed events, counts them, and disconnects after the threshold;
      a valid session continues unaffected.
- [x] Child session cookies are httpOnly/Secure/SameSite with idle and absolute expiry
      (done in P2H-12); device-nonce mismatch invalidates the session (done; see Status).

## Verification

```bash
npm run test -w @aria/api -- middleware routes/input-guard testing/adversarial
npm run test -w @aria/voice-worker -- event-validator
npm run test -w @aria/shared -- schema/strictness
npm run test -w @aria/tutor -- intent/normalise
```

## References

- `master-plan.md` §12 (rules 3, 4, 5)
- `realtime-agent-harness.md` — reconnect / outbox, "Voice safety: transcripts are not enough"
- P0-23, P1-13, P2-13, P2H-12, X-04
