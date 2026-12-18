import { runQuery } from '@/db/run-query';
import type { Queryable } from '@/db/types';
import { toPhonicsPattern, type PhonicsPatternRow } from '@/mappers/reading.mapper';
import type { PhonicsPattern } from '@/types/reading';

/**
 * P4-01: which patterns each child has been taught. `listTaught` has one caller, the
 * taught-patterns service; the decodable-text filter and passage generation go through it.
 */
export type StudentPhonicsRepository = Readonly<{
  withDb(db: Queryable): StudentPhonicsRepository;
  /**
   * The first teaching of a pattern's skill. A second recording keeps the first `taught_at`:
   * the moment a pattern was taught does not move because it was taught again.
   */
  recordTaught(
    input: Readonly<{
      studentId: string;
      patternId: string;
      at: Date;
      sourceEventId: string | null;
    }>,
  ): Promise<void>;
  /** The patterns this child has been taught, in ladder order. */
  listTaught(studentId: string): Promise<readonly PhonicsPattern[]>;
}>;

const SQL = {
  recordTaught: `INSERT INTO student_phonics (student_id, pattern_id, taught_at, source_event_id)
                 VALUES ($1, $2, $3, $4)
                 ON CONFLICT (student_id, pattern_id) DO NOTHING`,

  listTaught: `SELECT p.id, p.code, p.name, p.rung, p.graphemes, p.examples, p.band,
                      p.skill_code, p.sort_order
               FROM student_phonics sp
               JOIN phonics_pattern p ON p.id = sp.pattern_id
               WHERE sp.student_id = $1
               ORDER BY p.sort_order, p.code`,
} as const;

export function createStudentPhonicsRepository(db: Queryable): StudentPhonicsRepository {
  return {
    withDb: (next) => createStudentPhonicsRepository(next),
    recordTaught: async (input) => {
      await runQuery({
        db,
        operation: 'studentPhonics.recordTaught',
        sql: SQL.recordTaught,
        params: [input.studentId, input.patternId, input.at, input.sourceEventId],
      });
    },
    listTaught: async (studentId) => {
      const { rows } = await runQuery<PhonicsPatternRow>({
        db,
        operation: 'studentPhonics.listTaught',
        sql: SQL.listTaught,
        params: [studentId],
      });
      return rows.map(toPhonicsPattern);
    },
  };
}
