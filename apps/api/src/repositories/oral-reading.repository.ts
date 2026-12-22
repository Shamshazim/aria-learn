import { runQuery } from '@/db/run-query';
import type { Queryable } from '@/db/types';
import type { IdGenerator } from '@/lib/ids';
import { parseMissedWords, toOralReading, type OralReadingRow } from '@/mappers/reading.mapper';
import type { NewOralReading, OralReading } from '@/types/reading';

/** P4-01: oral-reading results. Written by P4-04's assessment; read for the parent's view. */
export type OralReadingRepository = Readonly<{
  withDb(db: Queryable): OralReadingRepository;
  insert(input: NewOralReading): Promise<OralReading>;
  /** The latest readings for a child, newest first. */
  listRecent(studentId: string, limit: number): Promise<readonly OralReading[]>;
  /** P4-04: durable readings with the passage read, newest first, for judging mastery. */
  listDurableWithPassage(
    studentId: string,
    limit: number,
  ): Promise<readonly Readonly<{ passage: string; missedWords: OralReading['missedWords'] }>[]>;
  /** P4-04: whether this session has already read this passage (a re-read counts for fluency only). */
  readInSession(sessionId: string, passageId: string): Promise<boolean>;
}>;

const COLUMNS = `id, student_id, session_id, event_id, passage_id, at, wcpm, wcpm_lower,
  wcpm_upper, accuracy, confidence, speaker, missed_words, durable`;

const SQL = {
  insert: `INSERT INTO oral_reading
             (id, student_id, session_id, event_id, passage_id, at, wcpm, wcpm_lower,
              wcpm_upper, accuracy, confidence, speaker, missed_words, durable)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13::jsonb, $14)
           RETURNING ${COLUMNS}`,

  listDurableWithPassage: `SELECT c.body ->> 'text' AS passage, o.missed_words
                           FROM oral_reading o JOIN content_item c ON c.id = o.passage_id
                           WHERE o.student_id = $1 AND o.durable
                           ORDER BY o.at DESC, o.id DESC LIMIT $2`,

  readInSession: `SELECT 1 FROM oral_reading WHERE session_id = $1 AND passage_id = $2 LIMIT 1`,

  listRecent: `SELECT ${COLUMNS} FROM oral_reading
               WHERE student_id = $1 ORDER BY at DESC, id LIMIT $2`,
} as const;

export function createOralReadingRepository(deps: {
  db: Queryable;
  ids: IdGenerator;
}): OralReadingRepository {
  const { db, ids } = deps;
  return {
    withDb: (next) => createOralReadingRepository({ ...deps, db: next }),
    insert: async (input) => {
      const { rows } = await runQuery<OralReadingRow>({
        db,
        operation: 'oralReading.insert',
        sql: SQL.insert,
        params: [
          ids.next(),
          input.studentId,
          input.sessionId,
          input.eventId,
          input.passageId,
          input.at,
          input.wcpm,
          input.wcpmLower,
          input.wcpmUpper,
          input.accuracy,
          input.confidence,
          input.speaker,
          JSON.stringify(input.missedWords),
          input.durable,
        ],
      });
      const row = rows[0];
      if (row === undefined) throw new Error('oralReading.insert returned no row');
      return toOralReading(row);
    },
    listDurableWithPassage: (studentId, limit) => listDurableWithPassage(db, studentId, limit),
    readInSession: async (sessionId, passageId) => {
      const { rows } = await runQuery({
        db,
        operation: 'oralReading.readInSession',
        sql: SQL.readInSession,
        params: [sessionId, passageId],
      });
      return rows.length > 0;
    },
    listRecent: async (studentId, limit) => {
      const { rows } = await runQuery<OralReadingRow>({
        db,
        operation: 'oralReading.listRecent',
        sql: SQL.listRecent,
        params: [studentId, limit],
      });
      return rows.map(toOralReading);
    },
  };
}

async function listDurableWithPassage(
  db: Queryable,
  studentId: string,
  limit: number,
): Promise<readonly Readonly<{ passage: string; missedWords: OralReading['missedWords'] }>[]> {
  const { rows } = await runQuery<{ passage: string | null; missed_words: unknown }>({
    db,
    operation: 'oralReading.listDurableWithPassage',
    sql: SQL.listDurableWithPassage,
    params: [studentId, limit],
  });
  return rows.flatMap((row) =>
    row.passage === null
      ? []
      : [{ passage: row.passage, missedWords: parseMissedWords(row.missed_words) }],
  );
}
