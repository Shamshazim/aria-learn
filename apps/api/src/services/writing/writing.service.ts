import type { Band } from '@aria/shared';

import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
  WritingTooLongError,
} from '@/errors';
import type { Clock } from '@/lib/clock';
import type { ChildWritingRepository } from '@/repositories/child-writing.repository';
import type { SessionRepository } from '@/repositories/session.repository';
import type { StudentRepository } from '@/repositories/student.repository';
import type { InputSafetyService } from '@/safety/flag.service';
import type { ChildWriting, WritingFocus } from '@/types/writing';

import { noticeChange, type ChangeNoticed } from './notice-change';

import type { WritingBand } from './focus-taxonomy';
import type { createOneNoteService } from './one-note.service';
import type { createWritingPromptService } from './prompt.service';

/**
 * P4-07: write → one note → rewrite → be noticed (`master-plan.md` §6.2).
 *
 * The crisis check runs on every piece of writing before anything else reads it (P1-13): a
 * draft that sets it off is stored, linked to its flag, and never coached. The draft is never
 * overwritten, only the newest piece takes a rewrite, and a piece takes at most two.
 */
export type WritingPromptResult = Readonly<{ promptId: string; prompt: string; skillCode: string }>;
export type DraftResult =
  | Readonly<{ kind: 'note'; writingId: string; focus: WritingFocus; note: string; reason: string }>
  | Readonly<{ kind: 'crisis'; writingId: string; say: string }>;
export type RevisionResult =
  | (Readonly<{ kind: 'acknowledged'; writingId: string }> & ChangeNoticed)
  | Readonly<{ kind: 'crisis'; writingId: string; say: string }>;

/** `master-plan.md` §5: a middle-band box is short, a senior workpad longer. */
const LIMITS: Readonly<Record<WritingBand, number>> = { middle: 400, senior: 2000 };

type Deps = Readonly<{
  sessions: Pick<SessionRepository, 'findById'>;
  students: Pick<StudentRepository, 'findById'>;
  writings: ChildWritingRepository;
  prompts: ReturnType<typeof createWritingPromptService>;
  notes: ReturnType<typeof createOneNoteService>;
  safety: Pick<InputSafetyService, 'check'>;
  clock: Clock;
}>;

type DraftInput = Readonly<{ sessionId: string; promptId: string; text: string }>;
type RevisionInput = Readonly<{ sessionId: string; writingId: string; text: string }>;

export type WritingService = Readonly<{
  prompt(studentId: string, sessionId: string): Promise<WritingPromptResult>;
  draft(studentId: string, input: DraftInput): Promise<DraftResult>;
  revision(studentId: string, input: RevisionInput): Promise<RevisionResult>;
}>;

export function createWritingService(deps: Deps): WritingService {
  return {
    prompt: async (studentId: string, sessionId: string): Promise<WritingPromptResult> => {
      const band = await openSession(deps, studentId, sessionId);
      const rung = await deps.prompts.rungFor(studentId, band);
      const last = await deps.writings.findLatest(studentId);
      const prompt = deps.prompts.promptFor(rung, last?.prompt ?? null);
      return { promptId: prompt.id, prompt: prompt.text, skillCode: rung };
    },
    draft: (
      studentId: string,
      input: Readonly<{ sessionId: string; promptId: string; text: string }>,
    ) => draft(deps, studentId, input),
    revision: (
      studentId: string,
      input: Readonly<{ sessionId: string; writingId: string; text: string }>,
    ) => revision(deps, studentId, input),
  };
}

async function draft(
  deps: Deps,
  studentId: string,
  input: Readonly<{ sessionId: string; promptId: string; text: string }>,
): Promise<DraftResult> {
  const band = await openSession(deps, studentId, input.sessionId);
  const prompt = deps.prompts.findById(input.promptId);
  if (prompt === null) throw new ValidationError(`unknown writing prompt ${input.promptId}`);
  withinLimit(input.text, band);
  const safety = await deps.safety.check({
    text: input.text,
    studentId,
    sessionId: input.sessionId,
    eventId: null,
  });
  const writing = await deps.writings.insert({
    studentId,
    sessionId: input.sessionId,
    skillCode: prompt.rung,
    at: deps.clock.now(),
    prompt: prompt.text,
    draft: input.text,
    safetyFlagId: safety.safe ? null : safety.flagId,
  });
  if (!safety.safe) return { kind: 'crisis', writingId: writing.id, say: safety.response };
  const student = await deps.students.findById(studentId);
  const note = await deps.notes.noteFor({
    draft: input.text,
    prompt: prompt.text,
    band,
    rung: prompt.rung,
    studentId,
    childName: student?.displayName ?? '',
  });
  await deps.writings.recordNote(writing.id, note);
  return {
    kind: 'note',
    writingId: writing.id,
    focus: note.focus,
    note: note.note,
    reason: note.reason,
  };
}

async function revision(
  deps: Deps,
  studentId: string,
  input: Readonly<{ sessionId: string; writingId: string; text: string }>,
): Promise<RevisionResult> {
  const band = await openSession(deps, studentId, input.sessionId);
  const writing = await rewritable(deps, studentId, input.writingId);
  withinLimit(input.text, band);
  const safety = await deps.safety.check({
    text: input.text,
    studentId,
    sessionId: input.sessionId,
    eventId: null,
  });
  if (!safety.safe) return { kind: 'crisis', writingId: writing.id, say: safety.response };
  const focus = writing.noteFocus;
  if (focus === null) throw new ConflictError('a piece with no note takes no rewrite');
  const noticed = noticeChange({
    focus,
    draft: writing.draft,
    revision: input.text,
    attempts: writing.revisionAttempts,
  });
  await deps.writings.recordRevision(writing.id, {
    revision: input.text,
    at: deps.clock.now(),
    acknowledgement: noticed.acknowledgement,
    noticedChange: noticed.noticedChange,
  });
  return { kind: 'acknowledged', writingId: writing.id, ...noticed };
}

/** The child's own newest piece, coached, and still open to a rewrite. */
async function rewritable(deps: Deps, studentId: string, writingId: string): Promise<ChildWriting> {
  const writing = await deps.writings.findById(writingId);
  // Same answer either way: a child probing ids learns nothing about another child's writing.
  if (writing?.studentId !== studentId) throw new NotFoundError('writing not found');
  const latest = await deps.writings.findLatest(studentId);
  if (latest?.id !== writing.id) throw new ConflictError('only the newest piece takes a rewrite');
  if (writing.safetyFlagId !== null) throw new ConflictError('a flagged piece is never coached');
  const retry = writing.revisionAttempts === 1 && writing.revision?.trim() === writing.draft.trim();
  if (writing.revisionAttempts > 0 && !retry) {
    throw new ConflictError('this piece has had its rewrite');
  }
  return writing;
}

async function openSession(deps: Deps, studentId: string, sessionId: string): Promise<WritingBand> {
  const session = await deps.sessions.findById(sessionId);
  if (session?.studentId !== studentId)
    throw new ForbiddenError('student session ownership mismatch');
  if (session.endedAt !== null) throw new ValidationError('session has already ended');
  return writingBand(session.band);
}

/** TK–2 writes letters and words with tiles (P4-08); this box is for the two older bands. */
function writingBand(band: Band): WritingBand {
  if (band === 'early')
    throw new ValidationError('the writing box is for the middle and senior bands');
  return band;
}

function withinLimit(text: string, band: WritingBand): void {
  if (text.length > LIMITS[band]) throw new WritingTooLongError(LIMITS[band]);
}
