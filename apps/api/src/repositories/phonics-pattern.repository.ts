import { runQuery } from '@/db/run-query';
import type { Queryable } from '@/db/types';
import type { IdGenerator } from '@/lib/ids';
import { toPhonicsPattern, type PhonicsPatternRow } from '@/mappers/reading.mapper';
import type { PhonicsPattern, PhonicsPatternSeed } from '@/types/reading';

/** P4-01: the phonics ladder's patterns. Seeded from `curriculum/reading`, never by a child. */
export type PhonicsPatternRepository = Readonly<{
  withDb(db: Queryable): PhonicsPatternRepository;
  /** Insert or update by `code`. An existing pattern keeps its id, so its references hold. */
  upsert(pattern: PhonicsPatternSeed): Promise<PhonicsPattern>;
  /** Every pattern, in ladder order. */
  list(): Promise<readonly PhonicsPattern[]>;
}>;

const COLUMNS = 'id, code, name, rung, graphemes, examples, band, skill_code, sort_order';

const SQL = {
  upsert: `INSERT INTO phonics_pattern
             (id, code, name, rung, graphemes, examples, band, skill_code, sort_order)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
           ON CONFLICT (code) DO UPDATE SET
             name = EXCLUDED.name, rung = EXCLUDED.rung, graphemes = EXCLUDED.graphemes,
             examples = EXCLUDED.examples, band = EXCLUDED.band,
             skill_code = EXCLUDED.skill_code, sort_order = EXCLUDED.sort_order
           RETURNING ${COLUMNS}`,

  list: `SELECT ${COLUMNS} FROM phonics_pattern ORDER BY sort_order, code`,
} as const;

export function createPhonicsPatternRepository(deps: {
  db: Queryable;
  ids: IdGenerator;
}): PhonicsPatternRepository {
  const { db, ids } = deps;
  return {
    withDb: (next) => createPhonicsPatternRepository({ ...deps, db: next }),
    upsert: async (pattern) => {
      const { rows } = await runQuery<PhonicsPatternRow>({
        db,
        operation: 'phonicsPattern.upsert',
        sql: SQL.upsert,
        params: [
          ids.next(),
          pattern.code,
          pattern.name,
          pattern.rung,
          [...pattern.graphemes],
          [...pattern.examples],
          pattern.band,
          pattern.skillCode,
          pattern.sortOrder,
        ],
      });
      const row = rows[0];
      if (row === undefined) throw new Error('phonicsPattern.upsert returned no row');
      return toPhonicsPattern(row);
    },
    list: async () => {
      const { rows } = await runQuery<PhonicsPatternRow>({
        db,
        operation: 'phonicsPattern.list',
        sql: SQL.list,
        params: [],
      });
      return rows.map(toPhonicsPattern);
    },
  };
}
