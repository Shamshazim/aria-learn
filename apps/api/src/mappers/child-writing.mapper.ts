import { z } from 'zod';

import { WRITING_FOCUSES } from '@/services/writing/focus-names';
import type { ChildWriting } from '@/types/writing';

import { unmappableRow } from './row';

export type ChildWritingRow = {
  id: string;
  student_id: string;
  session_id: string | null;
  skill_code: string | null;
  at: Date;
  prompt: string;
  draft: string;
  aria_note: string | null;
  aria_note_reason: string | null;
  note_focus: string | null;
  note_source: string | null;
  revision: string | null;
  revised_at: Date | null;
  revision_attempts: number;
  acknowledgement: string | null;
  noticed_change: boolean | null;
  safety_flag_id: string | null;
  deleted_at: Date | null;
};

const focusSchema = z.enum(WRITING_FOCUSES).nullable();
const sourceSchema = z.enum(['model', 'reviewed']).nullable();

/** P4-07: field by field; the focus and source are parsed, never asserted. */
export function toChildWriting(row: ChildWritingRow): ChildWriting {
  const focus = focusSchema.safeParse(row.note_focus);
  if (!focus.success) throw unmappableRow('child_writing', 'note_focus', row.id);
  const source = sourceSchema.safeParse(row.note_source);
  if (!source.success) throw unmappableRow('child_writing', 'note_source', row.id);
  return {
    id: row.id,
    studentId: row.student_id,
    sessionId: row.session_id,
    skillCode: row.skill_code,
    at: row.at,
    prompt: row.prompt,
    draft: row.draft,
    safetyFlagId: row.safety_flag_id,
    ariaNote: row.aria_note,
    ariaNoteReason: row.aria_note_reason,
    noteFocus: focus.data,
    noteSource: source.data,
    revision: row.revision,
    revisedAt: row.revised_at,
    revisionAttempts: row.revision_attempts,
    acknowledgement: row.acknowledgement,
    noticedChange: row.noticed_change,
    deletedAt: row.deleted_at,
  };
}
