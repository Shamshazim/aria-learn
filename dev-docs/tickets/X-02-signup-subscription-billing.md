# X-02 — Signup, subscription and billing

| | |
|---|---|
| **Phase** | Cross-cutting (needed for Phase 6 exit: "a parent renews") |
| **Track** | Decision + Backend + Frontend |
| **Depends on** | P2H-12, X-01 |
| **Blocks** | P6-01, P6-09, P7-04, P7-05 |
| **Parallel-safe with** | P3-*, P4-* |
| **Size** | M |

## Status

**Part 1 (backend) done, 2026-12-01,** on `feat/X-02-billing-backend`, pending review. It is
stacked on X-05's device nonce (#53). Part 2 is the web: `DisclosureStep`, `PlanStep` and
`BillingPage`.

- **Decided first:** `dev-docs/decisions/pricing.md`.
  - $12.99 a month or $99 a year, per family.
  - A 14-day trial with no card.
  - 3 children per family.
  - Stripe as the provider.
  - A 7-day grace period after a failed payment.
  - One paying parent per family.
- **Migration `034`** (027 was taken): `subscription`, one row per parent, and
  `subscription_event` with a unique `provider_event_id`. Both cascade from `parent`, and
  nothing cascades the other way. The event payload is the *normalised* event, never Stripe's
  raw body, which carries the parent's email and address.
- **`billing/`:**
  - Provider-neutral types, and the `PaymentProvider` port.
  - `adapters/stripe.adapter.ts` uses Stripe's HTTPS API with `fetch`; no SDK.
  - `stripe-events.ts` holds the documented HMAC-SHA256 signature check (five-minute tolerance,
    several `v1` signatures accepted) and a field-by-field event reader. It knows both Stripe
    API shapes for period ends and invoice subscriptions.
  - A pure `subscription-machine`, a pure `entitlement`, and `subscription.service`, which
    creates the trial at first use and applies each webhook as verify → store → lock → apply
    in one transaction.
- **Entitlement** is checked on `POST /student/arrival` and `POST /student/session` only, so
  "trial ends mid-session: the current session finishes; the next arrival is unentitled". An
  unentitled request gets **402 `PAYMENT_REQUIRED`**, whose body names no price. It sits behind
  `BILLING_ENFORCED`, off by default, which needs every Stripe setting before the API boots.
- **Routes:**
  - `GET /parent/billing` (the plan, for the billing page);
  - `POST /parent/billing/checkout` and `/portal` (a provider outage gives a 503 and writes
    nothing);
  - `POST /billing/webhook`, which reads the raw body. `app.ts` leaves that one path to
    `express.raw`, so the signature is checked over the exact bytes Stripe sent.
- **Child limit:** adding a fourth child gets **409 `CHILD_LIMIT_REACHED`**. Existing children
  keep their access.
- **Lint rule:** `apps/web/src/features/session/**` and `packages/tutor/src/**` cannot import
  billing (`BILLING_IMPORT_PATTERN`). A test proves it fires on both sides.

**Part 2 (web and disclosure) done, 2026-12-02,** on `feat/X-02-billing-web`, stacked on
part 1 (#54):

- **The cloud disclosure is built from this deployment's real configuration**
  (`privacy/disclosure/cloud-disclosure.ts`):
  - the AI vendors the routing actually uses, named once each;
  - the voice processors, when voice is on;
  - Supabase and Stripe, each marked as seeing only the grown-up's details;
  - every P0-23 category of learning detail.

  Its version is a fingerprint of all of that, so a new vendor or a reworded sentence is a new
  version and parents are asked again. Nobody has to remember to bump it.
- **Migration `035`** stores the accepted version on the parent row. Accepting any version
  other than the current one is a 409.
- **Adding a child** is refused with **403 `DISCLOSURE_REQUIRED`** until the current version is
  accepted, before the plan's child limit is checked.
- **Web, `features/account`:**
  - `DisclosureStep`: the vendors split by whose data they see, the per-category detail, and a
    checkbox that has to be ticked before Continue works.
  - `PlanStep`: $12.99 a month, $99 a year, the family facts.
  - `PlanSummary`: one sentence for every entitlement state, and Stripe's portal for paying
    families.
  - The `/parent/billing` page.
  - The parent page shows the disclosure in place of the add-child form until it is accepted.
- **The child's 402.** A class pick refused for the family's plan shows "Aria isn't available
  right now. A grown-up can help." That is a new `not_now` connection status. It gives no
  price and no reason, does not blame the internet, and does not retry. The create path used
  to turn every error into an outage; it now maps `PAYMENT_REQUIRED` first.

**Still not done:**

- ~~Emailing the parent once on a failed payment.~~ **Done (2026-12-02),** through Gmail: see
  `apps/api/src/notifications/`. The email goes out on the transition into `past_due` only,
  after the commit; a second failure, a replay or a late event sends nothing. It says the date
  lessons run until, links to the billing page, and says nothing is deleted. A failed send is
  logged and never undoes the payment state. With Gmail unconfigured, it logs that nothing was
  sent.
- **Operational steps before charging anyone:** Stripe Tax or tax registration (see
  `pricing.md`), creating the two prices, and pointing a webhook endpoint at
  `/api/v1/billing/webhook` with the eight event types `stripe-events.ts` reads.

## Why

`master-plan.md` §7: "a parent buys this for their own child first"; §13 Phase 6 exit: "a
parent renews without being asked"; §12.7: "no advertising, ever, no selling data, ever."
There is no way to pay, no trial, no entitlement check, and the plain-language cloud
disclosure that §12.1 demands at signup has nowhere to live. P7-04's cost-per-child number
has no price to be compared with.

## Scope

### Decide
Consumer price (monthly and yearly), trial length, per-family child count, and the payment
provider — recorded in `dev-docs/decisions/pricing.md` before code.

### Build
Signup flow with the cloud disclosure, a `PaymentProvider` port with one adapter, the
`subscription` table, webhook handling, entitlement middleware on student routes, grace
period, cancellation, and the parent-facing billing page.

### Do not build
No ads, no data sale, no upsell inside the child's session — ever. No usage-based pricing
shown to the child. No school/district plans (§14). No in-app purchase of "extra hints" or
anything a child could trigger.

## Design

```sql
-- migration 027_subscription.sql
subscription  id UUID PK, parent_id UUID REFERENCES parent(id) ON DELETE CASCADE,
              provider VARCHAR(32) NOT NULL, provider_customer_id TEXT NOT NULL,
              provider_subscription_id TEXT UNIQUE,
              plan VARCHAR(32) NOT NULL,            -- trial | monthly | yearly
              status VARCHAR(32) NOT NULL,          -- trialing | active | past_due | canceled | expired
              child_limit SMALLINT NOT NULL DEFAULT 3,
              trial_ends_at TIMESTAMPTZ, current_period_end TIMESTAMPTZ,
              canceled_at TIMESTAMPTZ, created_at TIMESTAMPTZ NOT NULL DEFAULT now()
subscription_event  id UUID PK, subscription_id UUID, provider_event_id TEXT UNIQUE,
              kind VARCHAR(64), payload JSONB, received_at TIMESTAMPTZ
```

```
apps/api/src/
  billing/
    payment-provider.port.ts      createCheckout, createPortalSession, verifyWebhook,
                                  parseEvent → normalised SubscriptionEvent
    adapters/stripe.adapter.ts    (or the decided provider); the only file importing its SDK
    entitlement.service.ts        isEntitled(parentId) → { entitled, reason, graceUntil }
    subscription.service.ts       state machine: trialing→active→past_due→(active|expired),
                                  →canceled at period end; idempotent on webhook replay
    webhook.controller.ts         verifies signature, stores event, applies transition
  middleware/require-entitlement.ts   on every /student/* route after student-access;
                                  unentitled → 402 with a parent-facing code, never a
                                  child-facing paywall (the child sees the P0-25 "not
                                  right now" screen; the parent gets the reason)
  routes/billing.routes.ts        POST /parent/billing/checkout, /portal, POST /billing/webhook
  repositories/subscription.repository.ts
apps/web/src/features/signup/
  DisclosureStep.tsx              §12.1 in plain words: what is sent, to which vendor
                                  (from ai.yaml endpoint names + voice-processor-map.md),
                                  why; explicit checkbox; version of the wording recorded on
                                  the parent row
  PlanStep.tsx  BillingPage.tsx
dev-docs/decisions/pricing.md
```

Rules:
- Entitlement is checked server-side on every student request; the client's idea of a plan
  is never trusted.
- Trial requires no card unless `pricing.md` decides otherwise; the decision is recorded.
- The disclosure wording is versioned; changing it re-prompts existing parents at next
  login.
- Cancellation keeps full access until `current_period_end`; data is retained per P6-06
  (deletion is the parent's explicit action, never a side effect of not paying).

### Edge cases
- Webhook arrives before the checkout redirect returns: the subscription row is created by
  the webhook; the redirect handler is idempotent.
- Duplicate or out-of-order webhooks: `provider_event_id` unique; transitions compare
  provider timestamps and ignore stale events.
- Payment fails: `past_due` with a 7-day grace (config); the child's sessions continue
  through grace; the parent is emailed once, not daily.
- Trial ends mid-session: the current session finishes; the next arrival is unentitled.
- Parent has more children than `child_limit`: cannot add another; existing children keep
  access.
- Provider outage during checkout: parent sees a retry page; nothing is written.
- Refund/chargeback: `subscription_event` records it; status → `canceled` at once; a
  P6-06 deletion is *not* triggered automatically.
- Two parents on one family: out of scope; one paying parent per family, recorded in
  `pricing.md`.

## Review findings (2026-12-02)

A second pass over the billing PRs found three problems:

- **Fixed: a partial refund ended the family's access.** Stripe sends `charge.refunded` for any
  refund, partial ones included. Only a charge refunded in full (`refunded: true`) now counts.
- **Fixed: a consent webhook retried after 24 hours failed forever.** Stripe forgets an
  idempotency key after 24 hours but retries a webhook for 3 days. The second refund was
  answered `charge_already_refunded`, which the webhook turned into a 500, and Stripe kept
  retrying. That answer now counts as refunded.
- **Open, needs a decision: a chargeback never reaches the family.** A Stripe Dispute carries
  no customer, subscription or metadata, only its charge and payment intent. So
  `charge.dispute.created` is stored as unmatched and changes nothing. Acting on it means
  looking the charge up in Stripe (`GET /v1/charges/:id`, for its customer) before the event
  is applied. That is a network call inside webhook handling, so it should be decided rather
  than slipped in. Until then, a disputed family keeps their access, which is the safer way
  for this to fail.

## Acceptance criteria

- [x] `pricing.md` records price, trial, child limit, provider, and the no-card decision.
- [x] Migration `027` applies; cascades from `parent`; `provider_event_id` unique. (As `034`.)
- [x] The state machine is unit tested for every transition including replay and
      out-of-order events.
- [x] Webhook signature verification rejects a tampered payload.
- [x] An unentitled parent's child gets a 402 on `/student/*` and the P0-25 screen; the
      child never sees a price or a paywall. (A 402 on arrival and new session; the calm
      `not_now` notice, proven in a browser.)
- [x] Grace period keeps sessions running for `past_due`; expiry ends them at the next
      arrival, not mid-session.
- [x] The disclosure step lists the actual configured vendors and must be accepted before
      any child row exists; the accepted version is stored.
- [x] Cancelling does not delete anything; a test proves rows remain.
- [x] No code path in `apps/web/src/features/session` or `packages/tutor` imports anything
      from `billing/` (lint rule).

## Verification

```bash
npm run test -w @aria/api -- billing middleware/require-entitlement
npm run test -w @aria/web -- signup
```

## References

- `master-plan.md` §7, §12.1, §12.7, §13 Phase 6, §14
- `cloud-model-layer.md` §9
- P0-25, P2H-12, P6-06, P7-04
