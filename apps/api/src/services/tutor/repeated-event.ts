import { tutorMoveSchema, type TutorInputEvent, type TutorMove } from '@aria/shared';

import type { SessionEventRecord } from '@/types/session';

/**
 * The moves a child's event already produced, when the same event arrives a second time.
 *
 * A request can reach the server twice — a proxy resends it, a connection drops after the
 * server has answered. A buffered turn is caught by the idempotency key, which replays the
 * stored body; a streamed turn has no body to store, so the key is released and the copy
 * would run the whole turn again. One tap of "I'm confused" then climbed the hint ladder
 * twice, and one answer was graded twice. The session's own record is the one place both
 * paths can ask "has this happened already?", so the question is asked here.
 *
 * Identity is the event's `id` *and* its `at`. The id alone is not enough: an older web
 * client numbers events from 1 on every page load, so a reloaded tab reuses ids from earlier
 * in the same session. A true duplicate is the same event, timestamp included; a reused id is
 * a new tap at a new moment, and is run.
 *
 * A turn's moves are the `aria` rows after its child row, up to the next child row. That holds
 * because turns in a session are serialised and each commits its input and moves together.
 */
export function earlierMoves(
  records: readonly SessionEventRecord[],
  event: Pick<TutorInputEvent, 'id' | 'at'>,
): readonly TutorMove[] | null {
  const index = records.findIndex(
    (record) => record.actor === 'child' && isSameEvent(record.payload, event),
  );
  if (index === -1) return null;
  const moves: TutorMove[] = [];
  for (const record of records.slice(index + 1)) {
    if (record.actor === 'child') break;
    if (record.actor === 'aria') moves.push(tutorMoveSchema.parse(record.payload));
  }
  return moves;
}

function isSameEvent(payload: object, event: Pick<TutorInputEvent, 'id' | 'at'>): boolean {
  return 'id' in payload && 'at' in payload && payload.id === event.id && payload.at === event.at;
}
