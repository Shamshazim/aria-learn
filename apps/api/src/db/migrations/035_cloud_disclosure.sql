-- 035 — X-02: which cloud disclosure a parent accepted, and when
--
-- `master-plan.md` §12.1: before a child exists, a parent reads in plain words what is sent
-- to which cloud vendor, and why, and says yes. The version is a fingerprint of the wording and
-- the vendor list (`privacy/disclosure/cloud-disclosure.ts`), so a reworded disclosure or a new
-- vendor is a new version, and a parent who accepted an older one is asked again at their next
-- sign-in before adding another child.
--
-- On the parent row, as X-02 asks: it is one answer per parent, overwritten by the next. The
-- separate consent record (P0-28) keeps its own history of the disclosure version shown.

ALTER TABLE parent ADD COLUMN IF NOT EXISTS cloud_disclosure_version TEXT
    CHECK (cloud_disclosure_version IS NULL OR length(cloud_disclosure_version) BETWEEN 1 AND 40);
ALTER TABLE parent ADD COLUMN IF NOT EXISTS cloud_disclosure_accepted_at TIMESTAMPTZ;
