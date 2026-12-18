import type { Skill } from '@aria/shared';

import { validatePhonicsLadder } from '@/curriculum/reading/ladder';
import { PHONICS_PATTERNS } from '@/curriculum/reading/phonics-patterns.data';
import type { PhonicsPatternRepository } from '@/repositories/phonics-pattern.repository';

/**
 * P4-01: the phonics ladder into `phonics_pattern`. Idempotent: an upsert by code, so a re-run
 * duplicates nothing and changes no id. Called at boot after the skills are seeded (each
 * pattern names its skill by foreign key), and by `npm run seed:reading`.
 *
 * The reading skills' prerequisite graph is checked by the inventory before either caller gets
 * here, so a cycle has already stopped them with its path.
 */
export async function seedPhonicsPatterns(
  patterns: Pick<PhonicsPatternRepository, 'upsert'>,
  skills: readonly Skill[],
): Promise<number> {
  validatePhonicsLadder(PHONICS_PATTERNS, skills);
  for (const pattern of PHONICS_PATTERNS) await patterns.upsert(pattern);
  return PHONICS_PATTERNS.length;
}
