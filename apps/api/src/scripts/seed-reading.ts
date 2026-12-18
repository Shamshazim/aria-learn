import { loadRepoEnvFile, readConfigOrExit } from '@/config';
import { createInventoryService } from '@/curriculum';
import { closePool, createPool } from '@/db';
import { systemClock } from '@/lib/clock';
import { uuidGenerator } from '@/lib/ids';
import { createLogger } from '@/lib/logger';
import { createPhonicsPatternRepository } from '@/repositories/phonics-pattern.repository';
import { createSkillStateRepository } from '@/repositories/skill-state.repository';
import { seedPhonicsPatterns } from '@/services/reading/seed-reading';

/**
 * `npm run seed:reading -w @aria/api` (P4-01).
 *
 * The API seeds the same rows every time it boots; this is for a database the API has not
 * started against yet, and for the ticket's verification. Skills first, because each pattern
 * names its skill by foreign key. Idempotent: run it as often as you like.
 */
async function main(): Promise<void> {
  loadRepoEnvFile();
  const config = readConfigOrExit();
  const logger = createLogger({ level: config.logLevel });
  // Builds and validates the inventory: a prerequisite cycle stops here, with its path.
  const inventory = createInventoryService();
  const pool = createPool(config.database, logger);
  try {
    const skills = inventory.listSkills();
    const misconceptions = skills.flatMap((skill) => inventory.listMisconceptions(skill.code));
    await createSkillStateRepository({ db: pool, clock: systemClock }).seed(skills, misconceptions);
    const patterns = createPhonicsPatternRepository({ db: pool, ids: uuidGenerator });
    const seeded = await seedPhonicsPatterns(patterns, skills);
    logger.info({ skills: skills.length, patterns: seeded }, 'Reading ladder seeded');
  } finally {
    await closePool(pool, logger);
  }
}

main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});
