import type { Skill } from '@aria/shared';

import { CurriculumValidationError } from '@/curriculum/validate';
import type { PhonicsPatternSeed } from '@/types/reading';

/**
 * P4-01: the ladder is checked before it is seeded, and a broken one stops the boot by name.
 *
 * Codes are permanent (the seed upserts by them), every pattern's skill must be a reading skill
 * that exists, and the teaching order may not step back down a rung: "a child cannot skip a
 * rung" only means something if the rungs come in order.
 */
export function validatePhonicsLadder(
  patterns: readonly PhonicsPatternSeed[],
  skills: readonly Skill[],
): void {
  const readingSkills = new Set(
    skills.filter((skill) => skill.subject === 'reading').map((skill) => skill.code),
  );
  const seen = new Set<string>();
  let previous: PhonicsPatternSeed | null = null;
  for (const pattern of [...patterns].sort((left, right) => left.sortOrder - right.sortOrder)) {
    if (seen.has(pattern.code)) {
      throw new CurriculumValidationError(`Phonics pattern ${pattern.code} is listed twice`);
    }
    seen.add(pattern.code);
    if (pattern.skillCode !== null && !readingSkills.has(pattern.skillCode)) {
      throw new CurriculumValidationError(
        `Phonics pattern ${pattern.code} names ${pattern.skillCode}, which is not a reading skill`,
      );
    }
    if (previous !== null && pattern.rung < previous.rung) {
      throw new CurriculumValidationError(
        `Phonics pattern ${pattern.code} on rung ${String(pattern.rung)} comes after ${previous.code} on rung ${String(previous.rung)}`,
      );
    }
    previous = pattern;
  }
}
