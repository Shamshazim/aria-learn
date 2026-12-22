import { z } from 'zod';

import { bandSchema } from '@aria/shared';

import type { OralReading, PhonicsPattern } from '@/types/reading';

import { unmappableRow } from './row';

/** P4-01: rows from `phonics_pattern` and `oral_reading`, parsed field by field. */
export type PhonicsPatternRow = {
  id: string;
  code: string;
  name: string;
  rung: number;
  graphemes: string[];
  examples: string[];
  band: string;
  skill_code: string | null;
  sort_order: number;
};

export type OralReadingRow = {
  id: string;
  student_id: string;
  session_id: string | null;
  event_id: string | null;
  passage_id: string | null;
  at: Date;
  wcpm: number | null;
  wcpm_lower: number | null;
  wcpm_upper: number | null;
  accuracy: string | null;
  confidence: string;
  speaker: string;
  missed_words: unknown;
  durable: boolean;
};

const rungSchema = z.union([
  z.literal(1),
  z.literal(2),
  z.literal(3),
  z.literal(4),
  z.literal(5),
  z.literal(6),
]);

/** `@aria/voice`'s `AlignedWord`, as it comes back out of JSONB. */
const missedWordsSchema = z.array(
  z.strictObject({
    reference: z.string().nullable(),
    spoken: z.string().nullable(),
    result: z.enum(['correct', 'substitution', 'omission', 'insertion']),
    confidence: z.number(),
  }),
);

export function toPhonicsPattern(row: PhonicsPatternRow): PhonicsPattern {
  const rung = rungSchema.safeParse(row.rung);
  if (!rung.success) throw unmappableRow('phonics_pattern', 'rung', row.id);
  const band = bandSchema.safeParse(row.band);
  if (!band.success) throw unmappableRow('phonics_pattern', 'band', row.id);
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    rung: rung.data,
    graphemes: [...row.graphemes],
    examples: [...row.examples],
    band: band.data,
    skillCode: row.skill_code,
    sortOrder: row.sort_order,
  };
}

/** Missed words read back out of JSONB, held to `AlignedWord`'s shape. */
export function parseMissedWords(value: unknown): OralReading['missedWords'] {
  return missedWordsSchema.parse(value);
}

export function toOralReading(row: OralReadingRow): OralReading {
  const confidence = z.enum(['low', 'adequate']).safeParse(row.confidence);
  if (!confidence.success) throw unmappableRow('oral_reading', 'confidence', row.id);
  const speaker = z.enum(['expected', 'uncertain']).safeParse(row.speaker);
  if (!speaker.success) throw unmappableRow('oral_reading', 'speaker', row.id);
  const missed = missedWordsSchema.safeParse(row.missed_words);
  if (!missed.success) throw unmappableRow('oral_reading', 'missed_words', row.id);
  return {
    id: row.id,
    studentId: row.student_id,
    sessionId: row.session_id,
    eventId: row.event_id,
    passageId: row.passage_id,
    at: row.at,
    wcpm: row.wcpm,
    wcpmLower: row.wcpm_lower,
    wcpmUpper: row.wcpm_upper,
    // NUMERIC arrives as a string from pg.
    accuracy: row.accuracy === null ? null : Number(row.accuracy),
    confidence: confidence.data,
    speaker: speaker.data,
    missedWords: missed.data,
    durable: row.durable,
  };
}
