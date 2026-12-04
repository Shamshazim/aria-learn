import type { Band, Grade, MoveKind, TutorInputEvent, TutorMove } from '@aria/shared';

import type { EngagementContext } from './engagement/types';
import type { MisconceptionHistory } from './scheduler/misconception';

export type SessionSnapshot = Readonly<{
  id: string;
  studentId: string;
  subject: string;
  grade: Grade;
  band: Band;
  skillCode: string | null;
  startedAt: Date;
  attempts: number;
  /** Wrong answers since the last right one, across items: the signal that a *skill* is stuck. */
  consecutiveWrong: number;
  /** `SILENCE` events since the child last did anything (P2H-01). */
  consecutiveSilences: number;
  /**
   * Turns on the *current item* that went nowhere: a wrong answer, "I don't know", a skip.
   *
   * This is what a human tutor counts. Hint, then another way, then show it and move on —
   * whether the child guessed wrong three times or shrugged three times. It starts again at
   * zero when a fresh question is asked, so a reveal never bleeds into the next item.
   */
  consecutiveStuck: number;
  /** Right answers in a row on the current skill, for knowing when a topic is done for today. */
  correctStreak: number;
  repeatedMisconception: string | null;
  lastApproach: string | null;
  unmetPrerequisite: string | null;
  /** The topic after this one in teaching order, or `null` where there is none to move to. */
  nextTopic: string | null;
  /**
   * P3-04: wrong answers in a row on the current skill, before this turn. Absent means the
   * caller does not track skills separately, and `consecutiveWrong` stands in.
   */
  wrongOnSkill?: number;
  /** P3-04: the misconception the last wrong answer on this item showed, if one was named. */
  previousMisconception?: string | null;
  /** P3-04: what the record says about each misconception seen on this skill, by id. */
  misconceptionHistory?: Readonly<Record<string, MisconceptionHistory>>;
  /** P3-04: a due skill in another strand of the subject, for when there is nothing to step back to. */
  alternateStrandSkill?: string | null;
  /**
   * P3-05: the session's engagement evidence and what has been done about it. Absent means the
   * caller derives none, and only what this event itself says is considered.
   */
  engagement?: EngagementContext;
  /**
   * P3-07: how many steps the current item's written method has. Absent or zero for an item
   * with no method to walk (a fact, a number-sense question): the policy is then unchanged.
   */
  procedureSteps?: number;
  /**
   * P3-08-F1: steps of the current item's method the child has already answered right. Each
   * is a turn on the item, like a stuck turn, so the next step pointed at counts both.
   */
  procedureStepsRight?: number;
}>;

export type LoadedTurnContext<TModelContext> = Readonly<{
  session: SessionSnapshot;
  modelContext: TModelContext;
  recentKinds: readonly string[];
}>;

/** Who chose the move that was made (P2H-06). */
export type PlanSource = 'policy' | 'planner' | 'planner-rejected';

export type MovePlan = Readonly<{
  kind: MoveKind;
  approach: string;
  reason: string;
  skillCode: string | null;
  attempt: number;
  /** The planner's one-line justification. Logged as evidence, never shown to a child. */
  rationale?: string;
  source?: PlanSource;
  /**
   * Why the policy chose this, in a form a query can read — the silence rung, later the
   * planner's allowed set and rationale (P2H-06). It is written to `session_event.evidence`
   * and never shown to a child.
   */
  evidence?: Readonly<Record<string, number | string | boolean>>;
}>;

export type PolicyDecision = Readonly<{
  allowedMoves: readonly MoveKind[];
  defaultPlan: MovePlan;
  graded: Readonly<{
    correct: boolean;
    misconception: string | null;
    /**
     * P2H-11: the strategies a correct answer on this skill actually proves the child used.
     *
     * Praise is only allowed to name one of these. It is the grader's list rather than the
     * prompt's because the grader is the only part of the turn that knows what the item
     * required — everything downstream is guessing.
     */
    strategies?: readonly string[];
    /**
     * P3-08-F1: this answer was graded against step `step` of the item's written method, not
     * against the whole item, and `correct` is about that step. A right step leaves the item
     * open: it is not praise, not a right answer on the skill, and not mastery evidence.
     */
    step?: number;
  }> | null;
  terminal: boolean;
  /**
   * The policy has already decided and the planner is skipped: safety, a limit, a ladder rung,
   * a repeated misconception, a stop request, personal information (P2H-06).
   */
  decisive: boolean;
  /** Why this plan, in codes a query can group by. Never shown to a child. */
  reasons: readonly string[];
}>;

/** One planner decision, for evidence and metrics (P2H-06). */
export type PlannerObservation = Readonly<{
  /** The session this decision belongs to, so a log line can be traced to a turn. */
  sessionId: string;
  allowedMoves: readonly MoveKind[];
  proposed: Readonly<{ kind: MoveKind; approach: string }> | null;
  accepted: boolean;
  source: PlanSource;
  rationale: string | null;
  /** Why the proposal was not used, or why none was asked for. */
  reason: string | null;
  /** What the port failed with, when it failed. Never a child's words. */
  error: string | null;
  ms: number;
}>;

export type PlannedTurn<TModelContext> = Readonly<{
  context: LoadedTurnContext<TModelContext>;
  event: TutorInputEvent;
  decision: PolicyDecision;
  plan: MovePlan;
}>;

export type CommittedTurn = Readonly<{
  event: TutorInputEvent;
  decision: PolicyDecision;
  plan: MovePlan;
  moves: readonly TutorMove[];
  privateEvidence: Readonly<Record<string, unknown>>;
  spans: Readonly<Record<string, number>>;
  /**
   * The skill the child was working on when this turn arrived. A `SWITCH` plan names where
   * the lesson goes next, so a graded answer is recorded against this, not against the plan.
   */
  practisedSkillCode?: string | null;
}>;

export type ResolvedContent = Readonly<{
  moves: readonly TutorMove[];
  privateEvidence: Readonly<Record<string, unknown>>;
}>;

export type TutorPorts<TModelContext> = Readonly<{
  loadContext(event: TutorInputEvent): Promise<LoadedTurnContext<TModelContext>>;
  applyPolicy(
    context: LoadedTurnContext<TModelContext>,
    event: TutorInputEvent,
  ): Promise<PolicyDecision>;
  planMove(
    input: Readonly<{
      context: LoadedTurnContext<TModelContext>;
      event: TutorInputEvent;
      allowedMoves: readonly MoveKind[];
      fallback: MovePlan;
    }>,
  ): Promise<MovePlan>;
  /**
   * How long the turn may wait for `planMove` before the policy's own plan is used. Enforced
   * here rather than inside the port, so a provider that ignores an abort cannot hold up a
   * child's turn (P2H-06).
   */
  plannerBudgetMs?(context: LoadedTurnContext<TModelContext>, event: TutorInputEvent): number;
  observePlan?(observation: PlannerObservation): void;
  /**
   * X-04: what the turn cost, for whatever is watching the §11 bars.
   *
   * Separate from `commit`, which writes the same spans to `session_event` for the report to
   * read later. A report answers "did we meet the bar last week"; this is what can answer
   * "are we meeting it now", and the two must not be the same call — a metrics sink that
   * fails has no business failing a child's turn.
   */
  observeTurn?(observation: TurnObservation): void;
  resolveContent(input: PlannedTurn<TModelContext>, signal?: AbortSignal): Promise<ResolvedContent>;
  commit(turn: CommittedTurn): Promise<void>;
  emit(moves: readonly TutorMove[]): Promise<readonly TutorMove[]>;
  nowMs(): number;
}>;

/** One finished turn, reduced to what a metric may carry: no child, no session, no words. */
export type TurnObservation = Readonly<{
  band: Band;
  moveKinds: readonly MoveKind[];
  spans: Readonly<Record<string, number>>;
}>;

export type SpeculativeTurn<TModelContext> = Readonly<{
  draft: PlannedTurn<TModelContext>;
  eventFingerprint: string;
}>;

export type TutorHarness<TModelContext> = Readonly<{
  handle(event: TutorInputEvent, signal?: AbortSignal): Promise<readonly TutorMove[]>;
  speculate(event: TutorInputEvent): Promise<SpeculativeTurn<TModelContext>>;
  finalize(
    event: TutorInputEvent,
    draft: SpeculativeTurn<TModelContext>,
    signal?: AbortSignal,
  ): Promise<readonly TutorMove[]>;
}>;
