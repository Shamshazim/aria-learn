import type { SkillGraph } from '@aria/tutor';

import { READING_SKILLS } from '@/curriculum/inventory/reading.skills';
import type { OralReadingRepository } from '@/repositories/oral-reading.repository';
import type { SkillStateRepository } from '@/repositories/skill-state.repository';
import type { StudentPhonicsRepository } from '@/repositories/student-phonics.repository';
import { recordAttempt } from '@/services/scheduler/record-attempt';
import type { PhonicsPattern } from '@/types/reading';

import { attributeMiscues, type PatternTally } from './attribute-miscues';

/**
 * P4-04: what a durable reading changes. Only a durable reading reaches here (P2-10 exit bar):
 *
 * - each taught pattern's accuracy in this reading is one attempt on the PH skill that
 *   teaches it — right at 90% or better;
 * - fluency is one attempt per FL.WCPM.n rung reached by `wcpm_lower`, the conservative end
 *   of the confidence band and never the estimate, and a wrong attempt on the next rung up;
 * - a taught pattern is mastered after at least two durable readings featuring it, at 95% or
 *   better across its last three. `mastered_at` is set here and nowhere else.
 */
export const PATTERN_ATTEMPT_RIGHT = 0.9;
export const MASTERY_ACCURACY = 0.95;
export const MASTERY_READINGS = 2;
const MASTERY_WINDOW = 3;
const HISTORY = 30;

const FLUENCY_RUNGS = READING_SKILLS.flatMap((skill) => {
  const match = /^FL\.WCPM\.(\d+)$/.exec(skill.code);
  return match?.[1] === undefined ? [] : [{ code: skill.code, wcpm: Number(match[1]) }];
}).sort((left, right) => left.wcpm - right.wcpm);

export type ReadingStateDeps = Readonly<{
  skills: SkillStateRepository;
  studentPhonics: Pick<StudentPhonicsRepository, 'markMastered'>;
  readings: Pick<OralReadingRepository, 'listDurableWithPassage'>;
  graph: SkillGraph;
}>;

export type DurableReading = Readonly<{
  studentId: string;
  at: Date;
  wcpmLower: number;
  tallies: readonly PatternTally[];
  taught: readonly PhonicsPattern[];
  sightWords: readonly string[];
  /** The same passage again this session: it counts for fluency, not for the patterns. */
  fluencyOnly: boolean;
}>;

export async function applyDurableReading(
  deps: ReadingStateDeps,
  reading: DurableReading,
): Promise<Readonly<{ mastered: readonly string[] }>> {
  for (const attempt of fluencyAttempts(reading.wcpmLower)) {
    await recordAttempt(deps.skills, deps.graph, {
      studentId: reading.studentId,
      latencyMs: null,
      at: reading.at,
      ...attempt,
    });
  }
  if (reading.fluencyOnly) return { mastered: [] };
  for (const attempt of patternAttempts(reading.tallies, reading.taught)) {
    await recordAttempt(deps.skills, deps.graph, {
      studentId: reading.studentId,
      latencyMs: null,
      at: reading.at,
      ...attempt,
    });
  }
  return { mastered: await recordMastery(deps, reading) };
}

/** One attempt per PH skill the reading exercised, pooling the patterns it teaches. */
function patternAttempts(
  tallies: readonly PatternTally[],
  taught: readonly PhonicsPattern[],
): readonly Readonly<{ skillCode: string; correct: boolean }>[] {
  const bySkill = new Map<string, { seen: number; missed: number }>();
  for (const tally of tallies) {
    const skillCode = taught.find((pattern) => pattern.code === tally.code)?.skillCode;
    if (skillCode === undefined || skillCode === null) continue;
    const pooled = bySkill.get(skillCode) ?? { seen: 0, missed: 0 };
    bySkill.set(skillCode, {
      seen: pooled.seen + tally.seen,
      missed: pooled.missed + tally.missed,
    });
  }
  return [...bySkill].map(([skillCode, pooled]) => ({
    skillCode,
    correct: accuracyOf(pooled) >= PATTERN_ATTEMPT_RIGHT,
  }));
}

/** Every rung reached is a right attempt; the first rung not reached is a wrong one. */
export function fluencyAttempts(
  wcpmLower: number,
): readonly Readonly<{ skillCode: string; correct: boolean }>[] {
  const reached = FLUENCY_RUNGS.filter((rung) => wcpmLower >= rung.wcpm);
  const next = FLUENCY_RUNGS.find((rung) => wcpmLower < rung.wcpm);
  return [
    ...reached.map((rung) => ({ skillCode: rung.code, correct: true })),
    ...(next === undefined ? [] : [{ skillCode: next.code, correct: false }]),
  ];
}

async function recordMastery(
  deps: ReadingStateDeps,
  reading: DurableReading,
): Promise<readonly string[]> {
  const history = (await deps.readings.listDurableWithPassage(reading.studentId, HISTORY)).map(
    (past) =>
      attributeMiscues({
        passage: past.passage,
        aligned: past.missedWords,
        sightWords: reading.sightWords,
        taught: new Set(reading.taught.map((pattern) => pattern.code)),
      }).patterns,
  );
  const mastered: string[] = [];
  for (const tally of reading.tallies) {
    const pattern = reading.taught.find((item) => item.code === tally.code);
    if (pattern === undefined || !masteredIn(history, tally.code)) continue;
    if (await deps.studentPhonics.markMastered(reading.studentId, pattern.id, reading.at)) {
      mastered.push(pattern.code);
    }
  }
  return mastered;
}

/** Its last three durable readings: at least two, and 95% or better across them. */
export function masteredIn(history: readonly (readonly PatternTally[])[], code: string): boolean {
  const recent = history
    .map((tallies) => tallies.find((tally) => tally.code === code))
    .filter((tally): tally is PatternTally => tally !== undefined && tally.seen > 0)
    .slice(0, MASTERY_WINDOW);
  if (recent.length < MASTERY_READINGS) return false;
  const pooled = recent.reduce(
    (sum, tally) => ({ seen: sum.seen + tally.seen, missed: sum.missed + tally.missed }),
    { seen: 0, missed: 0 },
  );
  return accuracyOf(pooled) >= MASTERY_ACCURACY;
}

function accuracyOf(tally: Readonly<{ seen: number; missed: number }>): number {
  return tally.seen === 0 ? 0 : (tally.seen - tally.missed) / tally.seen;
}
