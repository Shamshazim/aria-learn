import { describe, expect, it } from 'vitest';

import type { PlannedTurn } from '@aria/tutor';

import { createQualityGate } from '@/quality';
import { praiseTurn } from '@/services/content/move-inputs/__fixtures__/turns.fixture';
import { stepHintInputs } from '@/services/content/move-inputs/step-hint.inputs';
import type { ApiModelContext } from '@/services/content/turn-content.types';

/** A hint planned at one step of 157 ÷ 4, built from the shared fixture turn. */
function stepTurn(step: number): PlannedTurn<ApiModelContext> {
  const base = praiseTurn([]);
  return {
    ...base,
    plan: {
      ...base.plan,
      kind: 'HINT',
      approach: 'point-to-step',
      evidence: { procedureStep: step, procedureSteps: 4 },
    },
    context: {
      ...base.context,
      modelContext: {
        ...base.context.modelContext,
        answerKey: '39 r 1',
        arithmeticProblem: { skillCode: 'DIV.LONG', kind: 'division', left: '157', right: '4' },
      },
    },
  };
}

const gate = createQualityGate(() => ({ safe: true, categories: [] }));

function verdict(text: string, step: number) {
  return gate({
    id: 'hint',
    kind: 'text',
    band: 'middle',
    childText: text,
    factual: false,
    grounding: 'reviewed-bank',
    ...(stepHintInputs(stepTurn(step)).claims === undefined
      ? {}
      : { claims: stepHintInputs(stepTurn(step)).claims }),
  });
}

describe('a step hint (P3-07)', () => {
  it('names the step it points at', () => {
    expect(stepHintInputs(stepTurn(3)).lines[0]).toBe(
      'This is step 3 of 4 of the written method: Bring down the 7. How many 4s go into 37?',
    );
  });

  it('passes the gate when it points at the step without working it', () => {
    expect(verdict('Bring the 7 down next to the 3. How many fours fit into 37?', 3).verdict).toBe(
      'pass',
    );
  });

  it('fails the gate when it gives the step answer or the whole answer', () => {
    const stepAnswer = verdict('Four fits into 37 nine times, so write 9.', 3);
    expect(stepAnswer).toMatchObject({ verdict: 'fail' });
    const whole = verdict('Keep going and you will get 39 r 1.', 3);
    expect(whole).toMatchObject({ verdict: 'fail' });
  });

  it('gives nothing to a hint that is not a step', () => {
    const turn = stepTurn(1);
    expect(
      stepHintInputs({ ...turn, plan: { ...turn.plan, approach: 'single-nudge' } }).lines,
    ).toEqual([]);
  });
});

/** P3-08-F1: the same turn after a right answer to `step`, pointing at what comes next. */
function afterRightStep(
  step: number,
  approach: 'point-to-step' | 'whole-answer',
): PlannedTurn<ApiModelContext> {
  const turn = stepTurn(step + 1);
  return {
    ...turn,
    plan: { ...turn.plan, approach },
    decision: {
      ...turn.decision,
      graded: { correct: true, misconception: null, step },
    },
  };
}

describe('after a right step (P3-08-F1)', () => {
  it('says the step was right before pointing at the next one', () => {
    expect(stepHintInputs(afterRightStep(2, 'point-to-step')).lines).toEqual([
      'The child just got step 2 right. Say so in a few words first.',
      'This is step 3 of 4 of the written method: Bring down the 7. How many 4s go into 37?',
      'Point the child at this step only, and ask them to work it out. Do not give its answer, and do not give the final answer.',
    ]);
  });

  it('asks for the whole answer after the last step, and the gate holds it back', () => {
    const turn = afterRightStep(4, 'whole-answer');
    const inputs = stepHintInputs(turn);
    expect(inputs.lines[0]).toBe('The child just got step 4 right. Say so in a few words first.');
    expect(inputs.lines[1]).toContain('put the steps together');
    const said = (childText: string) =>
      gate({
        id: 'hint',
        kind: 'text',
        band: 'middle',
        childText,
        factual: false,
        grounding: 'reviewed-bank',
        ...(inputs.claims === undefined ? {} : { claims: inputs.claims }),
      });
    expect(said('Yes, one is left. Now put the steps in one answer for me.')).toMatchObject({
      verdict: 'pass',
    });
    expect(said('Yes! So the answer is 39 r 1.')).toMatchObject({ verdict: 'fail' });
  });

  it('says nothing about a step that was wrong', () => {
    const turn = afterRightStep(2, 'point-to-step');
    const wrong = {
      ...turn,
      decision: { ...turn.decision, graded: { correct: false, misconception: null, step: 2 } },
    };
    expect(stepHintInputs(wrong).lines[0]).toMatch(/^This is step 3/u);
  });
});
