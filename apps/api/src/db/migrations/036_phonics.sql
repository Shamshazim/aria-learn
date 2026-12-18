-- 036 — P4-01: the phonics ladder as rows, the patterns each child has been taught, and the
-- oral-reading results Phase 4 assessment will write.
--
-- Reserved 013 in the ticket map; the runner refuses a migration numbered behind one already
-- applied, so it takes the next free number after X-02's 035, as P3-01/02/04 did.
--
-- `master-plan.md` §6.1: "A child cannot skip a rung." Decodable text is only decodable against
-- *this* child's taught patterns, so the patterns and the per-child list are rows, not prose.

CREATE TABLE phonics_pattern (
    id UUID PRIMARY KEY,
    code VARCHAR(32) NOT NULL UNIQUE,
    name TEXT NOT NULL,
    rung SMALLINT NOT NULL CHECK (rung BETWEEN 1 AND 6),
    graphemes TEXT[] NOT NULL CHECK (cardinality(graphemes) > 0),
    examples TEXT[] NOT NULL CHECK (cardinality(examples) > 0),
    band VARCHAR(16) NOT NULL CHECK (band IN ('early', 'middle', 'senior')),
    -- The skill that teaches it. Null for the rung-6 patterns until a skill exists for them;
    -- a pattern with no skill cannot be taught, so it never reaches a child's list.
    skill_code VARCHAR(32) REFERENCES skill (code) ON DELETE RESTRICT,
    -- Not unique: the seed upserts row by row, and a reorder would collide mid-seed.
    sort_order INTEGER NOT NULL
);

CREATE TABLE student_phonics (
    student_id UUID NOT NULL REFERENCES student (id) ON DELETE CASCADE,
    pattern_id UUID NOT NULL REFERENCES phonics_pattern (id) ON DELETE CASCADE,
    -- When the pattern's skill was first taught to this child: never inferred from grade or age.
    taught_at TIMESTAMPTZ NOT NULL,
    -- Set only by P4-04 assessment evidence above its confidence threshold.
    mastered_at TIMESTAMPTZ CHECK (mastered_at IS NULL OR mastered_at >= taught_at),
    -- The teaching SAY or SHOW. SET NULL rather than block: erasing a session must not be
    -- refused because a pattern was taught in it, and the taught fact outlives the transcript.
    source_event_id UUID REFERENCES session_event (id) ON DELETE SET NULL,
    PRIMARY KEY (student_id, pattern_id)
);

CREATE TABLE oral_reading (
    id UUID PRIMARY KEY,
    student_id UUID NOT NULL REFERENCES student (id) ON DELETE CASCADE,
    session_id UUID REFERENCES session (id) ON DELETE CASCADE,
    event_id UUID REFERENCES session_event (id) ON DELETE SET NULL,
    -- A passage that was read cannot be deleted out from under the evidence it produced.
    passage_id UUID REFERENCES content_item (id) ON DELETE RESTRICT,
    at TIMESTAMPTZ NOT NULL DEFAULT now(),
    wcpm INTEGER CHECK (wcpm IS NULL OR wcpm >= 0),
    wcpm_lower INTEGER CHECK (wcpm_lower IS NULL OR wcpm_lower >= 0),
    wcpm_upper INTEGER CHECK (wcpm_upper IS NULL OR wcpm_upper >= 0),
    accuracy NUMERIC(4, 3) CHECK (accuracy IS NULL OR accuracy BETWEEN 0 AND 1),
    confidence VARCHAR(16) NOT NULL CHECK (confidence IN ('low', 'adequate')),
    speaker VARCHAR(16) NOT NULL CHECK (speaker IN ('expected', 'uncertain')),
    -- The aligned words the child missed; an array, never a transcript of the whole reading.
    missed_words JSONB NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(missed_words) = 'array'),
    -- false: kept for the parent's view, ignored by skill state (P4-04).
    durable BOOLEAN NOT NULL DEFAULT false,
    CHECK (wcpm_lower IS NULL OR wcpm_upper IS NULL OR wcpm_lower <= wcpm_upper)
);

CREATE INDEX oral_reading_student_at_idx ON oral_reading (student_id, at DESC);
