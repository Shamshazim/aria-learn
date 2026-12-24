import type { TutorMove } from '@aria/shared';

/** P4-08: Aria is listening to the child read the passage on this move out loud. */
export function isReadAloud(move: TutorMove): boolean {
  return move.kind === 'LISTEN' && move.purpose === 'read_aloud';
}
