import type { SkillGraph } from '@aria/tutor';
import { assessOralReading, type ReadingAssessment, type WordTiming } from '@aria/voice';

import { withTransaction } from '@/db/transaction';
import { NotFoundError, ValidationError } from '@/errors';
import type { Clock } from '@/lib/clock';
import type { Logger } from '@/lib/logger';
import type { OralReadingRepository } from '@/repositories/oral-reading.repository';
import type { PassageRepository } from '@/repositories/passage.repository';
import type { SkillStateRepository } from '@/repositories/skill-state.repository';
import type { StudentPhonicsRepository } from '@/repositories/student-phonics.repository';
import type { StudentRepository } from '@/repositories/student.repository';
import type { TaughtPatterns } from '@/types/reading';

import { attributeMiscues, sharedMissPattern, type MiscueAttribution } from './attribute-miscues';
import { readingEvidence, type ReadingEvidence } from './reading-evidence';
import { applyDurableReading } from './reading-state';

import type { TaughtPatternsService } from './taught-patterns.service';
import type { Pool } from 'pg';

/**
 * P4-04: a finished read-aloud, turned into evidence — but only when it is trustworthy.
 *
 * Every reading is stored, linked to its event so the parent transcript shows it. Only a
 * durable one (`reading-evidence.ts`) moves skill state or mastery; a low-confidence one, or a
 * sibling reading, changes nothing. A miss on a pattern the child was never taught means the
 * passage should not have reached them: it is pulled from service and logged as an error.
 *
 * The recogniser is never given the passage (P2-09); this sees the passage only to align.
 */
export type ReadAloudInput = Readonly<{
  studentId: string;
  sessionId: string;
  eventId: string;
  passageId: string | null;
  passage: string;
  words: readonly WordTiming[];
  onTaskMs: number;
  speaker: 'expected' | 'uncertain';
}>;

export type ReadingOutcome = Readonly<{
  readingId: string;
  evidence: ReadingEvidence;
  wcpm: number;
  wcpmLower: number;
  confidence: 'low' | 'adequate';
  attribution: MiscueAttribution;
  /** The one pattern two or more misses share, for a single hint; null when none repeats. */
  sharedMiss: string | null;
  mastered: readonly string[];
  /** The alignment, so the move after it can name a word read well or a sentence to retry. */
  aligned: ReadingAssessment['aligned'];
}>;

export type AssessDeps = Readonly<{
  pool: Pool;
  students: Pick<StudentRepository, 'findById'>;
  taught: Pick<TaughtPatternsService, 'taughtPatternsFor'>;
  readings: OralReadingRepository;
  studentPhonics: StudentPhonicsRepository;
  skills: SkillStateRepository;
  passages: Pick<PassageRepository, 'markUnverified'>;
  graph: SkillGraph;
  clock: Clock;
  logger: Pick<Logger, 'error'>;
}>;

export function createAssessService(deps: AssessDeps): Readonly<{
  onReadAloudFinal(input: ReadAloudInput): Promise<ReadingOutcome>;
}> {
  return { onReadAloudFinal: (input) => onReadAloudFinal(deps, input) };
}

async function onReadAloudFinal(deps: AssessDeps, input: ReadAloudInput): Promise<ReadingOutcome> {
  if (input.passageId === null) {
    throw new ValidationError('a read-aloud with no passage id cannot be assessed');
  }
  const student = await deps.students.findById(input.studentId);
  if (student === null) throw new NotFoundError('student not found');
  const at = deps.clock.now();
  const taught = await deps.taught.taughtPatternsFor(input.studentId);
  const assessment = assessOralReading({
    passage: input.passage,
    words: input.words,
    onTaskMs: input.onTaskMs,
    speaker: input.speaker,
  });
  const assessed: Assessed = {
    passageId: input.passageId,
    at,
    taught,
    assessment,
    evidence: readingEvidence(assessment, { grade: student.grade, at }),
    attribution: attributeMiscues({
      passage: input.passage,
      aligned: assessment.aligned,
      sightWords: taught.sightWords,
      taught: new Set(taught.patterns.map((pattern) => pattern.code)),
    }),
  };
  const stored = await store(deps, input, assessed);
  await pullIfUntaught(deps, assessed);
  return {
    ...stored,
    evidence: assessed.evidence,
    wcpm: assessment.wcpm,
    wcpmLower: assessment.confidence.lower,
    confidence: assessment.confidence.level,
    attribution: assessed.attribution,
    sharedMiss: sharedMissPattern(assessed.attribution),
    aligned: assessment.aligned,
  };
}

type Assessed = Readonly<{
  passageId: string;
  at: Date;
  taught: TaughtPatterns;
  assessment: ReadingAssessment;
  evidence: ReadingEvidence;
  attribution: MiscueAttribution;
}>;

/** The reading row, and — only when it is durable — everything it moves, in one transaction. */
function store(
  deps: AssessDeps,
  input: ReadAloudInput,
  assessed: Assessed,
): Promise<Readonly<{ readingId: string; mastered: readonly string[] }>> {
  const { assessment, evidence, at, passageId, taught } = assessed;
  return withTransaction(deps.pool, async (tx) => {
    const readings = deps.readings.withDb(tx);
    const fluencyOnly = await readings.readInSession(input.sessionId, passageId);
    const reading = await readings.insert({
      studentId: input.studentId,
      sessionId: input.sessionId,
      eventId: input.eventId,
      passageId,
      at,
      wcpm: assessment.wcpm,
      wcpmLower: assessment.confidence.lower,
      wcpmUpper: assessment.confidence.upper,
      accuracy: Math.round(evidence.accuracy * 1000) / 1000,
      confidence: assessment.confidence.level,
      speaker: input.speaker,
      missedWords: assessment.aligned.filter(
        (word) => word.result === 'substitution' || word.result === 'omission',
      ),
      durable: evidence.durable,
    });
    if (!evidence.durable) return { readingId: reading.id, mastered: [] };
    const applied = await applyDurableReading(
      {
        skills: deps.skills.withDb(tx),
        studentPhonics: deps.studentPhonics.withDb(tx),
        readings,
        graph: deps.graph,
      },
      {
        studentId: input.studentId,
        at,
        wcpmLower: assessment.confidence.lower,
        tallies: assessed.attribution.patterns,
        taught: taught.patterns,
        sightWords: taught.sightWords,
        fluencyOnly,
      },
    );
    return { readingId: reading.id, mastered: applied.mastered };
  });
}

/** A miss on an untaught pattern: the passage was never decodable for this child. */
async function pullIfUntaught(deps: AssessDeps, assessed: Assessed): Promise<void> {
  const misses = assessed.attribution.untaughtMisses;
  if (misses.length === 0) return;
  deps.logger.error(
    {
      event: 'passage_untaught_pattern_missed',
      passageId: assessed.passageId,
      patterns: [...new Set(misses.map((miss) => miss.pattern))],
    },
    'A child missed a pattern they were never taught: the passage was not decodable for them',
  );
  await deps.passages.markUnverified(assessed.passageId, assessed.at);
}
