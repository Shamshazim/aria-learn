import {
  PROTOCOL_VERSION,
  engagementResponseSchema,
  sessionIdSchema,
  turnResponseSchema,
  type EngagementRequest,
  type EngagementResponse,
  type TurnRequest,
  type TurnResponse,
  type TutorInputEvent,
  type TutorMove,
} from '@aria/shared';
import type { SkillGraph } from '@aria/tutor';

import { createArrivalController } from '@/controllers/arrival.controller';
import { createSessionControllers } from '@/controllers/session.controller';
import { createTelemetryController } from '@/controllers/telemetry.controller';
import { ForbiddenError, ValidationError } from '@/errors';
import { createClientTimingObserver } from '@/observability/client-metrics';
import { createArrivalObserver } from '@/observability/turn-metrics';
import type { QualityGate } from '@/quality';
import type { RouterDeps } from '@/routes';
import { createArrivalService } from '@/services/arrival/arrival.service';
import type { ClassOption } from '@/services/arrival/classes.service';
import { createArrivalContextLoader } from '@/services/arrival/context.loader';
import { createMoveFactory } from '@/services/moves/move-factory';
import type { ReadingTurnService } from '@/services/reading/reading-turn.service';
import { createEndService } from '@/services/session/end.service';
import { createResumeService } from '@/services/session/resume.service';
import { createSessionService } from '@/services/session/session.service';
import { createTurnTimingService } from '@/services/telemetry/turn-timing.service';
import type { createCrisisTurnService } from '@/services/tutor/crisis-turn.service';
import { earlierMoves } from '@/services/tutor/repeated-event';
import { turnMoves } from '@/services/tutor/safety-first';
import type { createTutorService } from '@/services/tutor/tutor.service';
import type { Student } from '@/types/student';

import { createIdentityRuntime, type IdentityRuntime } from './identity.runtime';
import { buildReadingTurn } from './reading.runtime';
import { buildWritingController } from './writing.runtime';

import type { MemoryRuntime } from './memory.runtime';
import type { Phase1Repositories, Phase1RuntimeDeps } from './runtime.types';

type ControllerRuntime = Readonly<{
  deps: Phase1RuntimeDeps;
  repositories: Phase1Repositories;
  tutor: ReturnType<typeof createTutorService>;
  crisis: ReturnType<typeof createCrisisTurnService>;
  /** P3-04: the skill graph the session plan and the arrival recommendation rank from. */
  graph: SkillGraph;
  /** P3-03, P3-06: the learner brief and the memory corrections. */
  memory: MemoryRuntime;
  gate: QualityGate;
  /** P2H-11: the display name of a skill, for the summary written when a session ends. */
  skillName(skillCode: string): string | null;
  /** The classes the picker shows a child; the inventory decides, the arrival reports. */
  classes(student: Student): readonly ClassOption[];
  cancelAhead(sessionId: string): void;
}>;

export function buildPhase1Controllers(runtime: ControllerRuntime): Readonly<{
  student: NonNullable<RouterDeps['student']>;
  /** X-04: the client timing route, behind the same child gate as `student`. */
  telemetry: NonNullable<RouterDeps['telemetry']>;
  turn(studentId: string, request: TurnRequest, signal?: AbortSignal): Promise<TurnResponse>;
  identity: IdentityRuntime;
}> {
  const lifecycle = buildLifecycle(runtime);
  // P2H-12: identity is built here because the idle sweep has to be able to end a tutor
  // session, and `end` is the first thing in the graph that can.
  const identity = createIdentityRuntime({
    deps: runtime.deps,
    repositories: runtime.repositories,
    end: lifecycle.end,
    memory: runtime.memory,
  });
  const arrival = buildArrival(runtime, runtime.gate);
  const serialize = createSessionTurnQueue();
  const reading = buildReadingTurn(runtime.deps, runtime.repositories, runtime.graph, runtime.gate);
  const turn = (studentId: string, request: TurnRequest, signal?: AbortSignal) =>
    serialize(request.sessionId ?? request.event.sessionId ?? 'missing', () =>
      turnResponse({ ...runtime, end: lifecycle.end, reading }, studentId, request, signal),
    );
  // Through the same queue as turns: a check-in must not race the answer it interrupts.
  const engagement = (studentId: string, request: EngagementRequest) =>
    serialize(request.sessionId, () =>
      engagementResponse({ ...runtime, end: lifecycle.end }, studentId, request),
    );
  return {
    student: {
      authorize: identity.childAuth,
      arrival: createArrivalController(arrival),
      sessions: createSessionControllers({
        sessions: lifecycle.sessions,
        end: lifecycle.end,
        turn,
        engagement,
        logger: runtime.deps.logger,
        ...(runtime.deps.segments === undefined ? {} : { segments: runtime.deps.segments }),
      }),
      writing: buildWritingController(runtime.deps, runtime.repositories, runtime.gate),
    },
    telemetry: {
      authorize: identity.childAuth,
      controller: createTelemetryController({ timings: buildTurnTimings(runtime) }),
    },
    turn,
    identity,
  };
}

/**
 * X-04 part 2: the two §11 bars only a browser can see.
 *
 * The observer is built here, from the same `metrics` instance the arrival observer uses, so
 * that one scrape of one process reports the server's halves and the client's halves of the
 * same session's latency.
 */
function buildTurnTimings(runtime: ControllerRuntime) {
  return createTurnTimingService({
    sessions: runtime.repositories.sessions,
    students: runtime.repositories.students,
    observe: createClientTimingObserver({ metrics: runtime.deps.metrics }),
  });
}

function createSessionTurnQueue() {
  const tails = new Map<string, Promise<void>>();
  return async <T>(sessionId: string, operation: () => Promise<T>): Promise<T> => {
    const previous = tails.get(sessionId) ?? Promise.resolve();
    let release = (): void => undefined;
    const current = new Promise<void>((resolve) => {
      release = resolve;
    });
    tails.set(sessionId, current);
    await previous;
    try {
      return await operation();
    } finally {
      release();
      if (tails.get(sessionId) === current) tails.delete(sessionId);
    }
  };
}

function buildLifecycle(runtime: ControllerRuntime) {
  const { deps, repositories } = runtime;
  const consolidation = runtime.memory.consolidation;
  const resume = createResumeService(repositories.events);
  const sessions = createSessionService({
    students: repositories.students,
    sessions: repositories.sessions,
    skills: repositories.skills,
    graph: runtime.graph,
    arrivals: repositories.arrivals,
    clock: deps.clock,
    ids: deps.ids,
    resume: resume.rebuild,
    start: (session, event) => runtime.tutor.handle(session.studentId, event),
    allowGradeOverride: deps.config.allowGradeOverride,
  });
  const end = createEndService({
    sessions: repositories.sessions,
    events: repositories.events,
    skillName: runtime.skillName,
    consolidation,
    clock: deps.clock,
    logger: deps.logger,
    schedule: deps.scheduleBackground ?? scheduleBackground,
    cancelAhead: runtime.cancelAhead,
    ...(deps.closeVoiceSession === undefined ? {} : { closeVoiceSession: deps.closeVoiceSession }),
  });
  return { sessions, end: end.end };
}

function scheduleBackground(task: () => Promise<void>): void {
  queueMicrotask(() => {
    void task();
  });
}

function buildArrival(
  runtime: ControllerRuntime,
  gate: Parameters<typeof createArrivalService>[0]['gate'],
) {
  const { deps, repositories } = runtime;
  const context = createArrivalContextLoader({
    students: repositories.students,
    sessions: repositories.sessions,
    events: repositories.events,
    skills: repositories.skills,
    graph: runtime.graph,
    memory: repositories.memory,
    clock: deps.clock,
  });
  return createArrivalService({
    load: context.load,
    arrivals: repositories.arrivals,
    moves: createMoveFactory({ ids: deps.ids, clock: deps.clock }),
    gate,
    classes: runtime.classes,
    nowMs: () => deps.clock.now().getTime(),
    observe: createArrivalObserver({ metrics: deps.metrics }),
    allowGradeOverride: deps.config.allowGradeOverride,
  });
}

type TurnRuntime = ControllerRuntime &
  Readonly<{ end: ReturnType<typeof createEndService>['end']; reading?: ReadingTurnService }>;

async function turnResponse(
  runtime: TurnRuntime,
  studentId: string,
  request: TurnRequest,
  signal?: AbortSignal,
): Promise<TurnResponse> {
  const sessionId = request.sessionId ?? request.event.sessionId;
  if (
    sessionId === undefined ||
    (request.event.sessionId !== undefined && request.event.sessionId !== sessionId)
  ) {
    throw new ValidationError('turn session ids must match');
  }
  const moves = await sessionEventMoves(
    runtime,
    { studentId, sessionId, event: request.event },
    signal,
  );
  return turnResponseSchema.parse({
    protocolVersion: PROTOCOL_VERSION,
    sessionId: sessionIdSchema.parse(sessionId),
    inResponseTo: request.event.id,
    at: runtime.deps.clock.now().toISOString(),
    moves,
  });
}

/**
 * P3-05: an engagement signal goes the same way as a turn — ownership, the session still
 * open, a break or an end acted on — but its answer may carry no moves at all.
 */
async function engagementResponse(
  runtime: TurnRuntime,
  studentId: string,
  request: EngagementRequest,
): Promise<EngagementResponse> {
  if (request.event.sessionId !== undefined && request.event.sessionId !== request.sessionId) {
    throw new ValidationError('engagement session ids must match');
  }
  const moves = await sessionEventMoves(runtime, {
    studentId,
    sessionId: request.sessionId,
    event: request.event,
  });
  return engagementResponseSchema.parse({
    protocolVersion: PROTOCOL_VERSION,
    sessionId: request.sessionId,
    inResponseTo: request.event.id,
    at: runtime.deps.clock.now().toISOString(),
    moves,
  });
}

/** One event through the tutor for a session this child owns and has not finished. */
async function sessionEventMoves(
  runtime: TurnRuntime,
  target: Readonly<{ studentId: string; sessionId: string; event: TutorInputEvent }>,
  signal?: AbortSignal,
): Promise<readonly TutorMove[]> {
  const { studentId, sessionId, event: incoming } = target;
  const session = await runtime.repositories.sessions.findById(sessionId);
  if (session?.studentId !== studentId)
    throw new ForbiddenError('student session ownership mismatch');
  // Before the ended check: a resent last turn gets its own END back, not a 400.
  const repeated = earlierMoves(await runtime.repositories.events.list(sessionId), incoming);
  if (repeated !== null) {
    runtime.deps.logger.info({ event: 'turn_repeated', sessionId }, 'Replayed a repeated turn');
    return repeated;
  }
  if (session.endedAt !== null) throw new ValidationError('session has already ended');
  const event = { ...incoming, sessionId: sessionIdSchema.parse(sessionId) };
  const moves = await turnMoves(runtime, studentId, event, signal);
  const terminal = moves.find((move) => move.kind === 'END' || move.kind === 'BREAK');
  if (terminal !== undefined) {
    await runtime.end({
      sessionId,
      studentId,
      reason:
        incoming.kind === 'LEAVE' ? 'child_left' : terminal.kind === 'BREAK' ? 'break' : 'complete',
    });
  }
  return moves;
}
