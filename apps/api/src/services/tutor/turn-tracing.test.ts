import { describe, expect, it } from 'vitest';

import {
  createTracer,
  PROTOCOL_VERSION,
  sessionIdSchema,
  tutorInputEventSchema,
  type SpanRecord,
} from '@aria/shared';

import { createIntentClassifier } from '@/ai/intent/model-intent.classifier';
import { fixedClock } from '@/lib/clock';
import { withSpan } from '@/observability/tracing/request-trace';
import { scrubLearnerContext } from '@/privacy';
import type { ApiModelContext } from '@/services/content/turn-content.service';
import { createTutorService } from '@/services/tutor/tutor.service';

/** X-04: a slow turn says which step was slow — and says nothing the child said. */
const NOW = new Date('2026-12-02T10:00:00.000Z');
const SESSION_ID = sessionIdSchema.parse('00000000-0000-4000-8000-000000000a01');

describe('a traced tutor turn', () => {
  it('times load, policy, plan, content and commit under the request', async () => {
    const spans: SpanRecord[] = [];
    const tracer = createTracer({ now: () => Date.now(), sink: (span) => spans.push(span) });
    const service = createTutorService({
      ports: {
        loadContext: () => Promise.resolve(context()),
        resolveContent: () => Promise.resolve({ moves: [], privateEvidence: {} }),
        commit: () => Promise.resolve(),
      },
      clock: fixedClock(NOW),
      sessionLimitMs: () => 20 * 60_000,
      requireOwnership: () => Promise.resolve(),
      latestMoveId: () => Promise.resolve(null),
      resyncAnswer: () => Promise.resolve(null),
      logger: { info: () => undefined },
      intent: createIntentClassifier({ ai: null }),
      planner: ({ fallback }) => Promise.resolve(fallback),
      tracer,
    });

    await withSpan(tracer, 'HTTP POST', () =>
      service.handle(
        'student-1',
        tutorInputEventSchema.parse({
          id: 'event-1',
          at: NOW.toISOString(),
          protocolVersion: PROTOCOL_VERSION,
          sessionId: SESSION_ID,
          kind: 'ANSWER',
          respondsTo: 'ask-1',
          text: 'my secret answer is five',
        }),
      ),
    );

    const request = spans.find((span) => span.name === 'HTTP POST');
    const steps = spans.filter((span) => span.name.startsWith('tutor.'));
    expect(new Set(steps.map((span) => span.name))).toEqual(
      new Set(['tutor.load', 'tutor.policy', 'tutor.plan', 'tutor.content', 'tutor.commit']),
    );
    for (const step of steps) {
      expect(step.traceId).toBe(request?.traceId);
      expect(step.parentSpanId).toBe(request?.spanId);
    }
    const content = steps.find((span) => span.name === 'tutor.content');
    expect(typeof content?.attributes['move.kind']).toBe('string');
    expect(JSON.stringify(spans)).not.toContain('secret');
  });
});

function context() {
  return {
    session: {
      id: SESSION_ID,
      studentId: 'student-1',
      subject: 'math',
      grade: '4' as const,
      band: 'middle' as const,
      skillCode: 'ADD.WITHIN_10',
      startedAt: new Date('2026-12-02T09:55:00.000Z'),
      attempts: 0,
      consecutiveWrong: 0,
      consecutiveSilences: 0,
      consecutiveStuck: 0,
      correctStreak: 0,
      nextTopic: null,
      repeatedMisconception: null,
      lastApproach: null,
      unmetPrerequisite: null,
    },
    modelContext: {
      scrubbed: scrubLearnerContext(
        { identifiers: {}, gradeBand: 'middle' },
        { pseudonym: 'omit' },
      ),
      answerKey: 'seven',
      latestQuestion: 'What is four plus three?',
      estimatedTokens: 0,
      retrievedFactIds: [],
      recentContentItemIds: [],
      recentIntents: [],
      arithmeticProblem: null,
      lesson: null,
      completionOnly: false,
      latestAsk: null,
    } satisfies ApiModelContext,
    recentKinds: [],
  };
}
