import { createWritingController } from '@/controllers/writing.controller';
import type { QualityGate } from '@/quality';
import { createChildWritingRepository } from '@/repositories/child-writing.repository';
import { createOneNoteService } from '@/services/writing/one-note.service';
import { createWritingPromptService } from '@/services/writing/prompt.service';
import { createWritingService } from '@/services/writing/writing.service';

import { buildInputSafety } from './talk.runtime';

import type { Phase1Repositories, Phase1RuntimeDeps } from './runtime.types';
import type { RequestHandler } from 'express';

/** P4-07: the writing coach, assembled from the same gate, model and crisis check as a turn. */
export function buildWritingController(
  deps: Phase1RuntimeDeps,
  repositories: Phase1Repositories,
  gate: QualityGate,
): RequestHandler {
  const writing = createWritingService({
    sessions: repositories.sessions,
    students: repositories.students,
    writings: createChildWritingRepository({ db: deps.pool, ids: deps.ids }),
    prompts: createWritingPromptService({ skills: repositories.skills }),
    notes: createOneNoteService({ ai: deps.ai, gate, logger: deps.logger }),
    safety: buildInputSafety(deps, repositories),
    clock: deps.clock,
  });
  return createWritingController({ writing });
}
