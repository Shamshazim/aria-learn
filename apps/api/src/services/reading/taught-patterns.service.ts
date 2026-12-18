import { sightWordsThrough } from '@/curriculum/reading/sight-words.data';
import type { StudentPhonicsRepository } from '@/repositories/student-phonics.repository';
import type { TaughtPatterns } from '@/types/reading';

/**
 * P4-01: what this child can decode — the patterns they have been taught, and the sight words
 * released with them. The only reader of `student_phonics`: the decodable-text filter (P4-02)
 * and passage generation (P4-03) ask here, so "taught" has one meaning.
 *
 * Taught means taught to *this* child, never inferred from grade or age: a new Grade 3 child
 * has an empty list until placement or teaching fills it. The empty set is a valid answer, and
 * with it only rung 0's sight words are decodable.
 */
export type TaughtPatternsService = Readonly<{
  taughtPatternsFor(studentId: string): Promise<TaughtPatterns>;
}>;

export function createTaughtPatternsService(deps: {
  studentPhonics: Pick<StudentPhonicsRepository, 'listTaught'>;
}): TaughtPatternsService {
  return {
    taughtPatternsFor: async (studentId) => {
      const patterns = await deps.studentPhonics.listTaught(studentId);
      const rung = Math.max(0, ...patterns.map((pattern) => pattern.rung));
      return { patterns, sightWords: sightWordsThrough(rung), rung };
    },
  };
}
