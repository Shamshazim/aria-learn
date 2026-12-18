import type { Band } from '@aria/shared';
import type { AlignedWord } from '@aria/voice';

/** P4-01: the six rungs of the phonics ladder (`master-plan.md` §6.1). */
export type PhonicsRung = 1 | 2 | 3 | 4 | 5 | 6;

/** One pattern as authored in `curriculum/reading/phonics-patterns.data.ts`. */
export type PhonicsPatternSeed = Readonly<{
  code: string;
  name: string;
  rung: PhonicsRung;
  graphemes: readonly string[];
  examples: readonly string[];
  band: Band;
  /** The reading skill that teaches it; null where no skill does yet. */
  skillCode: string | null;
  sortOrder: number;
}>;

/** A pattern as stored: the authored fields and the id its first seed gave it. */
export type PhonicsPattern = PhonicsPatternSeed & Readonly<{ id: string }>;

/** What a decodable-text check needs to know about one child (P4-02, P4-03). */
export type TaughtPatterns = Readonly<{
  /** Every pattern this child has been taught, in ladder order. */
  patterns: readonly PhonicsPattern[];
  /** Irregular words allowed so far: rung 0's, and each taught rung's. */
  sightWords: readonly string[];
  /** The highest rung with a taught pattern; 0 before any is taught. */
  rung: number;
}>;

export type OralReadingConfidence = 'low' | 'adequate';
export type OralReadingSpeaker = 'expected' | 'uncertain';

export type NewOralReading = Readonly<{
  studentId: string;
  sessionId: string | null;
  eventId: string | null;
  passageId: string | null;
  at: Date;
  wcpm: number | null;
  wcpmLower: number | null;
  wcpmUpper: number | null;
  accuracy: number | null;
  confidence: OralReadingConfidence;
  speaker: OralReadingSpeaker;
  /** The aligned words that were not read correctly; never the whole alignment. */
  missedWords: readonly AlignedWord[];
  durable: boolean;
}>;

export type OralReading = NewOralReading & Readonly<{ id: string }>;
