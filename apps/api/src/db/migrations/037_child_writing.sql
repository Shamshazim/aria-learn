-- 037 — P4-07: a child's writing, Aria's one note, and the rewrite.
--
-- Reserved 014 in the ticket map; the runner refuses a migration numbered behind one already
-- applied, so it takes the next free number after P4-01's 036.
--
-- `master-plan.md` §6.2: "Not a grade. Not a list of every error. One specific improvement,
-- and a reason." The draft is never overwritten: the rewrite sits beside it, because the two
-- together are "the most convincing evidence of growth a parent will ever see". Kept until the
-- parent deletes it (P6-06); `deleted_at` is only the undo window before that hard delete.

CREATE TABLE child_writing (
    id UUID PRIMARY KEY,
    student_id UUID NOT NULL REFERENCES student (id) ON DELETE CASCADE,
    -- The session can be erased on its own; the writing outlives it.
    session_id UUID REFERENCES session (id) ON DELETE SET NULL,
    skill_code VARCHAR(32) REFERENCES skill (code) ON DELETE RESTRICT,
    at TIMESTAMPTZ NOT NULL DEFAULT now(),
    prompt TEXT NOT NULL,
    draft TEXT NOT NULL CHECK (length(btrim(draft)) > 0 AND length(draft) <= 2000),
    aria_note TEXT,
    aria_note_reason TEXT,
    note_focus VARCHAR(32),
    -- 'model' or 'reviewed': whether the note was written for this draft or is the reviewed
    -- note for its focus, used when the model was unavailable or its note failed the gate.
    note_source VARCHAR(16) CHECK (note_source IS NULL OR note_source IN ('model', 'reviewed')),
    revision TEXT CHECK (revision IS NULL OR length(revision) <= 2000),
    revised_at TIMESTAMPTZ,
    revision_attempts SMALLINT NOT NULL DEFAULT 0 CHECK (revision_attempts BETWEEN 0 AND 2),
    acknowledgement TEXT,
    noticed_change BOOLEAN,
    -- A draft that set off the crisis path: stored, never coached, and linked to its flag.
    safety_flag_id UUID REFERENCES safety_flag (id) ON DELETE SET NULL,
    deleted_at TIMESTAMPTZ,
    CHECK (revised_at IS NULL OR revised_at >= at)
);

CREATE INDEX child_writing_student_at_idx ON child_writing (student_id, at DESC);
