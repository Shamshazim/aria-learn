import type { EventPayload } from '@/features/session/model/input-events';

/** P4-08: a decodable passage up on screen to be read aloud. */
export const readAloudScenario: readonly EventPayload[] = [
  { kind: 'SUBJECT_CHOSEN', subjectId: 'read-aloud', grade: '1', fromRecommendation: false },
];
