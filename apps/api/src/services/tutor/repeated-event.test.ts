import { describe, expect, it } from 'vitest';

import { PROTOCOL_VERSION, sessionIdSchema, tutorMoveSchema, type TutorMove } from '@aria/shared';

import { earlierMoves } from '@/services/tutor/repeated-event';
import type { SessionEventRecord } from '@/types/session';

const SESSION_ID = sessionIdSchema.parse('00000000-0000-4000-8000-000000000903');
const AT = '2026-08-25T10:00:00.000Z';
const LATER = '2026-08-25T10:05:00.000Z';

function hint(id: string): TutorMove {
  return tutorMoveSchema.parse({
    id,
    at: AT,
    protocolVersion: PROTOCOL_VERSION,
    sessionId: SESSION_ID,
    kind: 'HINT',
    speech: { text: 'Count on from three.' },
    display: [],
    expects: 'none',
  });
}

function record(
  seq: number,
  actor: SessionEventRecord['actor'],
  payload: SessionEventRecord['payload'],
): SessionEventRecord {
  return {
    id: `row-${String(seq)}`,
    sessionId: SESSION_ID,
    seq,
    at: new Date(AT),
    actor,
    kind: 'kind' in payload && typeof payload.kind === 'string' ? payload.kind : 'SYSTEM',
    text: null,
    skillCode: null,
    correct: null,
    latencyMs: null,
    evidence: {},
    payload,
  };
}

const confused = (id: string, at: string) => ({
  id,
  at,
  protocolVersion: PROTOCOL_VERSION,
  kind: 'CONFUSED',
});

describe('earlierMoves', () => {
  const records = [
    record(1, 'child', confused('web-event-1', AT)),
    record(2, 'aria', hint('hint-2')),
    record(3, 'system', {}),
    record(4, 'aria', hint('hint-4')),
    record(5, 'child', confused('web-event-2', LATER)),
    record(6, 'aria', hint('hint-6')),
  ];

  it('returns the moves the first arrival produced, and nothing from the turn after it', () => {
    expect(earlierMoves(records, { id: 'web-event-1', at: AT })?.map((move) => move.id)).toEqual([
      'hint-2',
      'hint-4',
    ]);
  });

  it('treats a reused id at a new moment as a new event', () => {
    expect(earlierMoves(records, { id: 'web-event-1', at: LATER })).toBeNull();
  });

  it('treats an id it has never seen as a new event', () => {
    expect(earlierMoves(records, { id: 'web-event-3', at: AT })).toBeNull();
  });

  it('answers a repeat that produced no moves with none, rather than running it again', () => {
    expect(earlierMoves(records.slice(0, 1), { id: 'web-event-1', at: AT })).toEqual([]);
  });
});
