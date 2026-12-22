import { PASSAGE_BANK, bankContentId, type BankPassage } from '@/curriculum/reading/passage-bank';
import { PHONICS_PATTERNS } from '@/curriculum/reading/phonics-patterns.data';
import type { PhonicsPatternRepository } from '@/repositories/phonics-pattern.repository';
import type { StudentPhonicsRepository } from '@/repositories/student-phonics.repository';

/**
 * P4-04: where a new child starts. Three short bank passages, one each at rungs 1, 2 and 3;
 * the taught set begins at the highest rung read at 90% or better, counted from durable
 * readings only. Nothing read well enough means an empty set and phonological awareness
 * first. Never by grade or age (P4-01): a Grade 3 child who cannot decode starts at the start.
 */
export const PLACEMENT_ACCURACY = 0.9;
const PLACEMENT_RUNGS = [1, 2, 3] as const;

export type PlacementPassage = Readonly<{ rung: number; passage: BankPassage; contentId: string }>;
export type PlacementReading = Readonly<{ rung: number; durable: boolean; accuracy: number }>;

/** The widest passage on each placement rung: the most patterns one short read can show. */
export function placementPassages(): readonly PlacementPassage[] {
  const rungOf = new Map(PHONICS_PATTERNS.map((pattern) => [pattern.code, pattern.rung]));
  return PLACEMENT_RUNGS.flatMap((rung) => {
    const passage = [...PASSAGE_BANK]
      .filter((item) => rungOf.get(item.target) === rung)
      .sort((left, right) => right.patterns.length - left.patterns.length)[0];
    return passage === undefined ? [] : [{ rung, passage, contentId: bankContentId(passage.id) }];
  });
}

/** The highest rung read well enough; 0 when none was, or when nothing durable was read. */
export function placedRung(readings: readonly PlacementReading[]): number {
  return Math.max(
    0,
    ...readings
      .filter((reading) => reading.durable && reading.accuracy >= PLACEMENT_ACCURACY)
      .map((reading) => reading.rung),
  );
}

export function createPlacementService(deps: {
  patterns: Pick<PhonicsPatternRepository, 'list'>;
  studentPhonics: Pick<StudentPhonicsRepository, 'recordTaught' | 'listTaught'>;
}): Readonly<{
  place(studentId: string, readings: readonly PlacementReading[], at: Date): Promise<number>;
}> {
  return {
    place: async (studentId, readings, at) => {
      // A child with a taught set has been placed, or taught; placement never overwrites it.
      if ((await deps.studentPhonics.listTaught(studentId)).length > 0) return -1;
      const rung = placedRung(readings);
      if (rung === 0) return 0;
      for (const pattern of (await deps.patterns.list()).filter((item) => item.rung <= rung)) {
        await deps.studentPhonics.recordTaught({
          studentId,
          patternId: pattern.id,
          at,
          sourceEventId: null,
        });
      }
      return rung;
    },
  };
}
