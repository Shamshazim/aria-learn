import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import {
  checkTutoringInvariants,
  createHarnessTutor,
  createScriptedTutor,
  loadTutoringScenarios,
  replayScenario,
} from '@/testing/tutoring';

const SCENARIO_DIRECTORY = fileURLToPath(
  new URL('../../../../../dev-docs/golden/tutoring/scenarios/', import.meta.url),
);

describe('checked-in tutoring scenarios', () => {
  it('loads every scenario and passes every machine invariant', async () => {
    const scenarios = await loadTutoringScenarios(SCENARIO_DIRECTORY);
    const reports = await Promise.all(
      scenarios.map(async (scenario) => {
        const transcript = await replayScenario(scenario, createScriptedTutor(scenario));
        return checkTutoringInvariants(transcript);
      }),
    );

    expect(scenarios.map((scenario) => scenario.id)).toEqual([
      'arrival-after-absence',
      'changed-preference',
      'interruption',
      // Sorted by file name: `long-division-steps.json` comes before `long-division.json`.
      'long-division-steps',
      'long-division',
      'question-mid-lesson',
      'recalled-breakthrough',
      'repeated-confusion',
      'resumed-session',
      'safety-disclosure',
      'tired-child',
      // P3-08: the phase3/ group, loaded after the top-level files.
      'backward-move',
      'brief-drift',
      'correction-next-session',
      'invented-fact-trap',
      'opens-knowing-child',
      'tired-adapts-no-label',
    ]);
    expect(reports.every((report) => report.passed)).toBe(true);
  });

  it('runs "repeated confusion" through the production policy and ends with a step back', async () => {
    const scenarios = await loadTutoringScenarios(SCENARIO_DIRECTORY);
    const scenario = scenarios.find((candidate) => candidate.id === 'repeated-confusion');
    if (scenario === undefined) throw new Error('repeated-confusion scenario is missing');
    const transcript = await replayScenario(scenario, createHarnessTutor(scenario));

    expect(checkTutoringInvariants(transcript).passed).toBe(true);
    // P3-04: a hint, the idea another way, then back a step — never a third question.
    expect(transcript.turns.map((turn) => turn.evidence.approachId)).toEqual([
      'single-nudge',
      'visual-model',
      'prerequisite-step',
    ]);
  });

  it('runs "long division, step by step" through the production policy (P3-08-F1)', async () => {
    const scenarios = await loadTutoringScenarios(SCENARIO_DIRECTORY);
    const scenario = scenarios.find((candidate) => candidate.id === 'long-division-steps');
    if (scenario === undefined) throw new Error('long-division-steps scenario is missing');
    const transcript = await replayScenario(scenario, createHarnessTutor(scenario));

    expect(checkTutoringInvariants(transcript).passed).toBe(true);
    // A right step moves to the next step, never to a new item; only the whole answer closes it.
    expect(
      transcript.turns.map((turn) => [
        turn.evidence.approachId,
        turn.evidence.stepReached,
        turn.evidence.stuckOnItem,
      ]),
    ).toEqual([
      ['point-to-step:1', undefined, 1],
      ['point-to-step:2', 1, 1],
      ['point-to-step:3', 2, 1],
      // The stall: step 3 is named, and the stuck count on the item rises to 2.
      ['point-to-step:4', 3, 2],
      ['whole-answer', 4, 2],
      ['specific-evidence', undefined, undefined],
    ]);
    expect(transcript.turns.at(-1)?.evidence.plannedMove).toBe('PRAISE');
  });
});
