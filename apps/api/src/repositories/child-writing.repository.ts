import { runQuery } from '@/db/run-query';
import type { Queryable } from '@/db/types';
import type { IdGenerator } from '@/lib/ids';
import { toChildWriting, type ChildWritingRow } from '@/mappers/child-writing.mapper';
import type { ChildWriting, NewChildWriting, WritingNote } from '@/types/writing';

/**
 * P4-07: a child's writing. The draft is written once, by `insert`, and no statement here can
 * change it: the note and the rewrite are added beside it.
 */
export type ChildWritingRepository = Readonly<{
  withDb(db: Queryable): ChildWritingRepository;
  insert(input: NewChildWriting): Promise<ChildWriting>;
  recordNote(id: string, note: WritingNote): Promise<void>;
  recordRevision(
    id: string,
    input: Readonly<{
      revision: string;
      at: Date;
      acknowledgement: string;
      noticedChange: boolean;
    }>,
  ): Promise<ChildWriting | null>;
  findById(id: string): Promise<ChildWriting | null>;
  /** The child's newest piece; only it accepts a rewrite. */
  findLatest(studentId: string): Promise<ChildWriting | null>;
}>;

const COLUMNS = `id, student_id, session_id, skill_code, at, prompt, draft, aria_note,
  aria_note_reason, note_focus, note_source, revision, revised_at, revision_attempts,
  acknowledgement, noticed_change, safety_flag_id, deleted_at`;

const SQL = {
  insert: `INSERT INTO child_writing
             (id, student_id, session_id, skill_code, at, prompt, draft, safety_flag_id)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
           RETURNING ${COLUMNS}`,
  recordNote: `UPDATE child_writing
               SET aria_note = $2, aria_note_reason = $3, note_focus = $4, note_source = $5
               WHERE id = $1`,
  // The attempt count is the guard: a third rewrite is refused by the row's own CHECK.
  recordRevision: `UPDATE child_writing
                   SET revision = $2, revised_at = $3, acknowledgement = $4, noticed_change = $5,
                       revision_attempts = revision_attempts + 1
                   WHERE id = $1 AND deleted_at IS NULL
                   RETURNING ${COLUMNS}`,
  findById: `SELECT ${COLUMNS} FROM child_writing WHERE id = $1 AND deleted_at IS NULL`,
  findLatest: `SELECT ${COLUMNS} FROM child_writing
               WHERE student_id = $1 AND deleted_at IS NULL
               ORDER BY at DESC, id DESC LIMIT 1`,
} as const;

export function createChildWritingRepository(deps: {
  db: Queryable;
  ids: IdGenerator;
}): ChildWritingRepository {
  const { db, ids } = deps;
  const one = async (operation: string, sql: string, params: unknown[]) => {
    const { rows } = await runQuery<ChildWritingRow>({ db, operation, sql, params });
    const row = rows[0];
    return row === undefined ? null : toChildWriting(row);
  };
  return {
    withDb: (next) => createChildWritingRepository({ ...deps, db: next }),
    insert: async (input) => {
      const created = await one('childWriting.insert', SQL.insert, [
        ids.next(),
        input.studentId,
        input.sessionId,
        input.skillCode,
        input.at,
        input.prompt,
        input.draft,
        input.safetyFlagId,
      ]);
      if (created === null) throw new Error('childWriting.insert returned no row');
      return created;
    },
    recordNote: async (id, note) => {
      await runQuery({
        db,
        operation: 'childWriting.recordNote',
        sql: SQL.recordNote,
        params: [id, note.note, note.reason, note.focus, note.source],
      });
    },
    recordRevision: (id, input) =>
      one('childWriting.recordRevision', SQL.recordRevision, [
        id,
        input.revision,
        input.at,
        input.acknowledgement,
        input.noticedChange,
      ]),
    findById: (id) => one('childWriting.findById', SQL.findById, [id]),
    findLatest: (studentId) => one('childWriting.findLatest', SQL.findLatest, [studentId]),
  };
}
