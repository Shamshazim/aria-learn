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
  /**
   * P4-04: a taught pattern the child has now read accurately enough, often enough. Only a
   * taught row can be mastered, and only once: the first moment stays.
   */
  markMastered(studentId: string, patternId: string, at: Date): Promise<boolean>;
}>;

const SQL = {
  recordTaught: `INSERT INTO student_phonics (student_id, pattern_id, taught_at, source_event_id)
                 VALUES ($1, $2, $3, $4)
                 ON CONFLICT (student_id, pattern_id) DO NOTHING`,

  markMastered: `UPDATE student_phonics SET mastered_at = $3
                 WHERE student_id = $1 AND pattern_id = $2 AND mastered_at IS NULL`,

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
    markMastered: async (studentId, patternId, at) => {
      const { rowCount } = await runQuery({
        db,
        operation: 'studentPhonics.markMastered',
        sql: SQL.markMastered,
        params: [studentId, patternId, at],
      });
      return (rowCount ?? 0) > 0;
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
