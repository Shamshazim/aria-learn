export { createTutorHarness } from './turn.service';
export { allowedMovesFor } from './policy/allowed-moves';
export { approachesFor, PLANNER_APPROACHES } from './policy/approaches';
export { createTeachingPolicy } from './policy/teaching-policy';
export { silenceRung } from './policy/silence-ladder';
export { readingDecision, READ_WELL, READING_FLOOR } from './policy/reading-policy';
export type { ReadingDecision, ReadingDecisionInput } from './policy/reading-policy';
export { MASTERED_TOPIC_REASON, MASTERY_STREAK } from './policy/stuck-policy';
export { shouldArmSilenceTimer, silenceWindowMs } from './policy/silence-timer';
export type { SilenceArmInput } from './policy/silence-timer';
export { classifyIntent } from './intent/rules';
export { foldForMatching } from './intent/normalise';
export { INTENTS, MODEL_PASS_CONFIDENCE } from './intent/intent.types';
export { PERSONAL_INFO_PATTERNS } from './intent/personal-info.patterns';
export type { Intent, IntentHints, IntentResult } from './intent/intent.types';
export type {
  CommittedTurn,
  LoadedTurnContext,
  MovePlan,
  PlannedTurn,
  PlannerObservation,
  PlanSource,
  PolicyDecision,
  ResolvedContent,
  SessionSnapshot,
  SpeculativeTurn,
  TutorHarness,
  TutorPorts,
} from './types';
export * from './scheduler';
export * from './engagement';
export { ENGAGEMENT_NOTED } from './policy/engagement-policy';
export { selfCorrection } from './intent/self-correction';
export type { SelfCorrection } from './intent/self-correction';
export * from './phase3-exit';
