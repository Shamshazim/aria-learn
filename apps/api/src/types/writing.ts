import type { WRITING_FOCUSES } from '@/services/writing/focus-names';

/** P4-07: the focuses a note may name, one at a time (`services/writing/focus-taxonomy.ts`). */
export type WritingFocus = (typeof WRITING_FOCUSES)[number];

export type NoteSource = 'model' | 'reviewed';

export type NewChildWriting = Readonly<{
  studentId: string;
  sessionId: string | null;
  skillCode: string | null;
  at: Date;
  prompt: string;
  draft: string;
  safetyFlagId: string | null;
}>;

export type ChildWriting = NewChildWriting &
  Readonly<{
    id: string;
    ariaNote: string | null;
    ariaNoteReason: string | null;
    noteFocus: WritingFocus | null;
    noteSource: NoteSource | null;
    revision: string | null;
    revisedAt: Date | null;
    revisionAttempts: number;
    acknowledgement: string | null;
    noticedChange: boolean | null;
    deletedAt: Date | null;
  }>;

export type WritingNote = Readonly<{
  focus: WritingFocus;
  note: string;
  reason: string;
  source: NoteSource;
}>;
