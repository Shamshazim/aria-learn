import type { TutorMove } from '@aria/shared';

import type { MoveFactory } from '@/services/moves/move-factory';

import type { ResolvedPassage } from './passage.service';

/**
 * P4-03: "Read this to me." A `LISTEN` for reading aloud, with the passage on screen. It
 * carries no `vocabularyHint`: biasing the speech recogniser with the passage would make the
 * assessment (P4-04) hear words the child never said, and the schema forbids it.
 */
export function readAloudMove(
  factory: MoveFactory,
  input: Readonly<{ skillId: string; passage: ResolvedPassage }>,
): TutorMove {
  return factory.make({
    kind: 'LISTEN',
    skillId: input.skillId,
    purpose: 'read_aloud',
    expects: 'speech',
    speech: { text: 'Read this to me.' },
    display: [{ type: 'passage', body: input.passage.text }],
  });
}
