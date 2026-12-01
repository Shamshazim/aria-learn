-- 034 — X-02: a family's subscription, and every provider event that changed it
--
-- X-02 sketched this as 027; that number was taken long ago, so it takes the next free one.
-- Prices, trial and limits are decided in `dev-docs/decisions/pricing.md`.
--
-- One subscription per parent: a family has one paying parent (pricing.md). Everything
-- cascades from `parent`, so erasing a parent erases their billing rows — and nothing here
-- ever cascades the other way: not paying never deletes a child (P6-06).

CREATE TABLE IF NOT EXISTS subscription (
    id                       UUID        PRIMARY KEY,
    parent_id                UUID        NOT NULL UNIQUE REFERENCES parent (id) ON DELETE CASCADE,
    provider                 VARCHAR(32) NOT NULL,
    -- Null for a trial: no card is asked for, so the provider has not heard of this family yet.
    provider_customer_id     TEXT,
    provider_subscription_id TEXT        UNIQUE,
    plan                     VARCHAR(32) NOT NULL CHECK (plan IN ('trial', 'monthly', 'yearly')),
    status                   VARCHAR(32) NOT NULL
        CHECK (status IN ('trialing', 'active', 'past_due', 'canceled', 'expired')),
    child_limit              SMALLINT    NOT NULL DEFAULT 3 CHECK (child_limit BETWEEN 1 AND 10),
    trial_ends_at            TIMESTAMPTZ,
    current_period_end       TIMESTAMPTZ,
    -- When a payment first failed; the grace period runs from here.
    past_due_since           TIMESTAMPTZ,
    canceled_at              TIMESTAMPTZ,
    -- The provider's own timestamp of the last event applied, so an older event that arrives
    -- late is recognised and ignored rather than undoing a newer one.
    provider_event_at        TIMESTAMPTZ,
    created_at               TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at               TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT subscription_trial_has_end CHECK (plan <> 'trial' OR trial_ends_at IS NOT NULL)
);

-- Every webhook, stored before it is applied. `provider_event_id` is unique, so a replayed
-- webhook is recognised by the insert itself and applied at most once. `payload` is the
-- normalised event (ids, kind, status, dates), never the provider's raw body: Stripe's events
-- carry the parent's email and billing address, which nothing here has any use for.
CREATE TABLE IF NOT EXISTS subscription_event (
    id                UUID        PRIMARY KEY,
    subscription_id   UUID        REFERENCES subscription (id) ON DELETE CASCADE,
    provider_event_id TEXT        NOT NULL UNIQUE,
    kind              VARCHAR(64) NOT NULL,
    payload           JSONB       NOT NULL,
    received_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS subscription_event_subscription_idx
    ON subscription_event (subscription_id);
