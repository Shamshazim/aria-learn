-- 038 — P4-04: a passage that made a child miss a pattern they were never taught.
--
-- `verified_at` is NOT NULL (003): a row in the content cache is one the gate passed. When a
-- reading shows the passage asked for a pattern outside the child's taught set, the passage
-- was not decodable for them after all, and it must stop being served — to them and to every
-- child sharing its cache key. Kept, not deleted: the readings of it still point at it.
ALTER TABLE content_item ADD COLUMN unverified_at TIMESTAMPTZ;
