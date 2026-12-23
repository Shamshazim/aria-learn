import type { SkillGraph } from '@aria/tutor';

import type { QualityGate } from '@/quality';
import { createOralReadingRepository } from '@/repositories/oral-reading.repository';
import { createStudentPhonicsRepository } from '@/repositories/student-phonics.repository';
import { createMoveFactory } from '@/services/moves/move-factory';
import { createAssessService } from '@/services/reading/assess.service';
import { createPassageService } from '@/services/reading/passage.service';
import {
  createReadingTurnService,
  type ReadingTurnService,
} from '@/services/reading/reading-turn.service';
import { createTaughtPatternsService } from '@/services/reading/taught-patterns.service';

import type { Phase1Repositories, Phase1RuntimeDeps } from './runtime.types';

/**
 * P4-04: reading aloud as a turn, assembled from the same gate, model, skill graph and tables
 * a tutor turn uses: P4-03's passages, P4-04's assessment, and the reading policy after it.
 */
export function buildReadingTurn(
  deps: Phase1RuntimeDeps,
  repositories: Phase1Repositories,
  graph: SkillGraph,
  gate: QualityGate,
): ReadingTurnService {
  const studentPhonics = createStudentPhonicsRepository(deps.pool);
  const taught = createTaughtPatternsService({ studentPhonics });
  const passages = createPassageService({
    taught,
    passages: repositories.passages,
    ai: deps.ai,
    gate,
    clock: deps.clock,
    logger: deps.logger,
  });
  const assess = createAssessService({
    pool: deps.pool,
    students: repositories.students,
    taught,
    readings: createOralReadingRepository({ db: deps.pool, ids: deps.ids }),
    studentPhonics,
    skills: repositories.skills,
    passages: repositories.passages,
    graph,
    clock: deps.clock,
    logger: deps.logger,
  });
  return createReadingTurnService({
    pool: deps.pool,
    events: repositories.events,
    passages,
    assess,
    taught,
    moves: (sessionId) => createMoveFactory({ ids: deps.ids, clock: deps.clock, sessionId }),
  });
}
