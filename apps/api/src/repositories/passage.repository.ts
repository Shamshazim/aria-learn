import { z } from 'zod';

import { runQuery } from '@/db/run-query';
import type { Queryable } from '@/db/types';
import type { IdGenerator } from '@/lib/ids';

/**
 * P4-03: decodable passages in the verified content cache (`content_item`, kind `passage`).
 * Two sources share the table: the reviewed bank, seeded at boot under stable ids, and model
 * passages that passed the gate, keyed by the taught set that verified them.
 */
export type StoredPassage = Readonly<{
  contentId: string;
  text: string;
  target: string;
  patterns: readonly string[];
  source: 'bank' | 'generated';
}>;

export type PassageRepository = Readonly<{
  withDb(db: Queryable): PassageRepository;
  upsertBank(
    input: Readonly<{
      contentId: string;
      skillCode: string;
      text: string;
      target: string;
      patterns: readonly string[];
    }>,
  ): Promise<void>;
  insertGenerated(
    input: Readonly<{
      cacheKey: string;
      skillCode: string;
      band: string;
      text: string;
      target: string;
      patterns: readonly string[];
      sourceModel: string;
      promptVersion: string;
      at: Date;
    }>,
  ): Promise<StoredPassage>;
  /** Verified generations for a taught set, least used first. */
  findByKey(cacheKey: string): Promise<readonly StoredPassage[]>;
  /** The texts of the last few passages this child read aloud (P4-04 writes the readings). */
  recentlyRead(studentId: string, limit: number): Promise<readonly string[]>;
  markUsed(contentId: string): Promise<void>;
  /** P4-04: a passage a reading showed was not decodable for the child; never served again. */
  markUnverified(contentId: string, at: Date): Promise<void>;
  /** The passages marked so, so the bank can skip its own as well as the cache's. */
  listUnverified(): Promise<ReadonlySet<string>>;
}>;

const bodySchema = z.object({
  text: z.string(),
  target: z.string(),
  patterns: z.array(z.string()),
  source: z.enum(['bank', 'generated']),
});

type PassageRow = { id: string; body: unknown };

const SQL = {
  upsertBank: `INSERT INTO content_item (id, kind, skill_code, band, body, verified_at)
               VALUES ($1, 'passage', $2, 'early', $3::jsonb, now())
               ON CONFLICT (id) DO UPDATE SET skill_code = EXCLUDED.skill_code, body = EXCLUDED.body`,
  insertGenerated: `INSERT INTO content_item
                      (id, kind, skill_code, band, body, source_model, prompt_name, prompt_version,
                       verified_at)
                    VALUES ($1, 'passage', $2, $3, $4::jsonb, $5, 'passage', $6, $7)
                    RETURNING id, body`,
  findByKey: `SELECT id, body FROM content_item
              WHERE kind = 'passage' AND personalised_for IS NULL AND unverified_at IS NULL
                AND body ->> 'cacheKey' = $1
              ORDER BY times_used, created_at, id`,
  recentlyRead: `SELECT c.body ->> 'text' AS text
                 FROM oral_reading o JOIN content_item c ON c.id = o.passage_id
                 WHERE o.student_id = $1
                 ORDER BY o.at DESC, o.id DESC LIMIT $2`,
  markUsed: 'UPDATE content_item SET times_used = times_used + 1 WHERE id = $1',
  markUnverified: `UPDATE content_item SET unverified_at = $2
                   WHERE id = $1 AND kind = 'passage' AND unverified_at IS NULL`,
  listUnverified: `SELECT id FROM content_item WHERE kind = 'passage' AND unverified_at IS NOT NULL`,
} as const;

export function createPassageRepository(deps: {
  db: Queryable;
  ids: IdGenerator;
}): PassageRepository {
  const { db, ids } = deps;
  return {
    withDb: (next) => createPassageRepository({ ...deps, db: next }),
    upsertBank: (input) => upsertBank(db, input),
    insertGenerated: (input) => insertGenerated(db, ids, input),
    findByKey: async (cacheKey) => {
      const { rows } = await runQuery<PassageRow>({
        db,
        operation: 'passage.findByKey',
        sql: SQL.findByKey,
        params: [cacheKey],
      });
      return rows.map(toPassage);
    },
    recentlyRead: async (studentId, limit) => {
      const { rows } = await runQuery<{ text: string | null }>({
        db,
        operation: 'passage.recentlyRead',
        sql: SQL.recentlyRead,
        params: [studentId, limit],
      });
      return rows.flatMap((row) => (row.text === null ? [] : [row.text]));
    },
    markUnverified: async (contentId, at) => {
      await runQuery({
        db,
        operation: 'passage.markUnverified',
        sql: SQL.markUnverified,
        params: [contentId, at],
      });
    },
    listUnverified: async () => {
      const { rows } = await runQuery<{ id: string }>({
        db,
        operation: 'passage.listUnverified',
        sql: SQL.listUnverified,
        params: [],
      });
      return new Set(rows.map((row) => row.id));
    },
    markUsed: async (contentId) => {
      await runQuery({ db, operation: 'passage.markUsed', sql: SQL.markUsed, params: [contentId] });
    },
  };
}

async function upsertBank(
  db: Queryable,
  input: Parameters<PassageRepository['upsertBank']>[0],
): Promise<void> {
  const body = { text: input.text, target: input.target, patterns: input.patterns, source: 'bank' };
  await runQuery({
    db,
    operation: 'passage.upsertBank',
    sql: SQL.upsertBank,
    params: [input.contentId, input.skillCode, JSON.stringify(body)],
  });
}

async function insertGenerated(
  db: Queryable,
  ids: IdGenerator,
  input: Parameters<PassageRepository['insertGenerated']>[0],
): Promise<StoredPassage> {
  const body = {
    text: input.text,
    target: input.target,
    patterns: input.patterns,
    source: 'generated',
    cacheKey: input.cacheKey,
  };
  const { rows } = await runQuery<PassageRow>({
    db,
    operation: 'passage.insertGenerated',
    sql: SQL.insertGenerated,
    params: [
      ids.next(),
      input.skillCode,
      input.band,
      JSON.stringify(body),
      input.sourceModel,
      input.promptVersion,
      input.at,
    ],
  });
  const row = rows[0];
  if (row === undefined) throw new Error('passage.insertGenerated returned no row');
  return toPassage(row);
}

function toPassage(row: PassageRow): StoredPassage {
  const body = bodySchema.parse(row.body);
  return { contentId: row.id, ...body };
}
