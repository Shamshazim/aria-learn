import { PASSAGE_BANK, bankContentId } from '@/curriculum/reading/passage-bank';
import { PHONICS_PATTERNS } from '@/curriculum/reading/phonics-patterns.data';
import type { PassageRepository } from '@/repositories/passage.repository';

/**
 * P4-03: the reviewed bank into `content_item`, under ids derived from each passage's bank id,
 * so an oral reading (P4-04) can point at the passage it was of. Idempotent: an upsert.
 */
export async function seedPassageBank(
  passages: Pick<PassageRepository, 'upsertBank'>,
): Promise<number> {
  for (const passage of PASSAGE_BANK) {
    await passages.upsertBank({
      contentId: bankContentId(passage.id),
      skillCode:
        PHONICS_PATTERNS.find((pattern) => pattern.code === passage.target)?.skillCode ?? 'PH.CVC',
      text: passage.text,
      target: passage.target,
      patterns: passage.patterns,
    });
  }
  return PASSAGE_BANK.length;
}
