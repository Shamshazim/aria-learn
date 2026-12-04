# Pricing and billing decision (X-02)

Status: **decided 2026-12-01 by the repo owner.** Recorded before any billing code, as X-02
requires.

| Decision                     | Value                                                                          |
| ---------------------------- | ------------------------------------------------------------------------------ |
| Monthly price                | **$12.99 per family per month**                                                |
| Yearly price                 | **$99 per family per year** (about 36% off twelve months)                      |
| Trial                        | **14 days, no card required**                                                  |
| Children per family          | **3** (`subscription.child_limit`, default 3)                                  |
| Payment provider             | **Stripe** (Checkout for sign-up, Billing Portal for changes and cancellation) |
| Grace after a failed payment | **7 days** (`past_due`); sessions keep working through it                      |
| Paying parents per family    | **One.** Two parents sharing a family is out of scope (X-02 edge cases)        |

## What follows from these

- **No card for the trial.** A trial is a `subscription` row with `plan = trial`, `status =
trialing` and `trial_ends_at`, created for a parent the first time their child is checked for
  entitlement. Nothing is sent to Stripe until the parent chooses a plan. The trial's start is
  the first use, not sign-up.
- **Stripe is behind a port.** `apps/api/src/billing/payment-provider.port.ts` is the
  interface. `adapters/stripe.adapter.ts` is the only file that talks to Stripe, over its HTTPS
  API with `fetch`; no SDK is added. Webhook signatures are verified with Stripe's documented
  HMAC-SHA256 scheme over `timestamp.payload`, with a five-minute tolerance.
- **Sales tax and VAT are not handled by Stripe Checkout by default.** Stripe is not a merchant
  of record, unlike Paddle or Lemon Squeezy, the alternatives considered. Turning on Stripe Tax,
  or registering where required, is an operational step before charging customers outside the
  home jurisdiction. It is not code, and it is not done here.
- **Prices live in Stripe.** The API is configured with the two Stripe price ids
  (`STRIPE_PRICE_MONTHLY`, `STRIPE_PRICE_YEARLY`), not amounts, so a price change is a Stripe
  change plus this document, never a deploy.
- **Enforcement is a switch.** `BILLING_ENFORCED` defaults to `false`, so development, the demo
  student and the current pilot are unaffected until launch. When it is `true`, the Stripe
  settings must all be present or the API refuses to boot.
- **Unchanged from X-02:**
  - The child never sees a price or a paywall: an unentitled request gets a 402 with a
    parent-facing code, and the child app shows the P0-25 "not right now" screen.
  - Not paying never deletes anything. Deletion is the parent's own act (P6-06).
  - No ads, no data sale, no upsell in a child's session, ever (`master-plan.md` §12.7).

## Verifiable parental consent by card check (P0-28)

COPPA requires verifiable parental consent before collecting anything from a child under
thirteen. The FTC's approved methods include a card used in a monetary transaction. The owner
chose that method; counsel should confirm it for this product before launch.

1. **The order.** A parent must accept the cloud disclosure first. The consent record stores
   the disclosure version the parent was shown.
2. **The check.** `POST /parent/consent/card-check` returns Stripe's checkout page for a one-off
   payment of `CONSENT_CHECK_CENTS` (default 50, Stripe's US minimum). The payment carries
   `metadata.purpose = consent`, the parent and the disclosure version.
3. **The webhook.** When Stripe's signed `checkout.session.completed` says the check was
   **paid**, the API refunds it (idempotent on the event id), then records the event and a
   `consent_record` in one transaction: method `credit_card`, with the payment intent as its
   reference. A replay records nothing more. A refund that fails records nothing, so Stripe's
   retry does both again.
4. **The gate.** Only then can a child be added. The server already refused a child without
   consent (`CONSENT_REQUIRED`), and still does.
5. **No self-service grant.** The old `POST /parent/consent`, which let a signed-in parent
   write their own consent record with any method and reference, **is removed**. Consent is
   written only by the verified webhook. `GET /parent/consent` still lists the history, for
   the audit and for the parent app.

**Consequence for the trial:** the trial still asks for no card for *billing*. Every family
does need a card once, briefly, for *consent*, and is refunded. That is the honest way to
describe it to parents.
