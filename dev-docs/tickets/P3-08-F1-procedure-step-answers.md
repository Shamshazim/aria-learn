# P3-08-F1 — Procedure items: collect and grade each step's answer

|                |                        |
| -------------- | ---------------------- |
| **Phase**      | 3 (finding from P3-08) |
| **Track**      | Backend + Tutor        |
| **Depends on** | P3-07 strand 3         |
| **Size**       | M                      |

## Status

**Done, 2026-12-01,** on `fix/P3-08-F1-procedure-step-answers`, pending review. It is stacked
on X-03-F1 (#51).

- **Grading.** When the latest asking was a step hint, an answer that is not the whole answer
  is graded against that step's answer: `graded.step` names the step, and `correct` is about
  that step. The whole answer closes the item whenever it comes. Step answers match no
  misconception, because the signatures are written for answers to the whole item.
- **Policy** (`packages/tutor`):
  - A right step is decisive. It is met with a hint at the next step
    (`procedure_step_right`). After the last step, a `whole-answer` hint asks the child to put
    the steps together.
  - A right step is never praise, never counts towards mastering the topic, and neither clears
    nor adds to the run of wrong answers.
  - Every turn on the item, right step or stuck, is a turn on the next step, so
    `REVEAL_BEFORE_STEPS` is unchanged in meaning.
- **The record.**
  - A right step is written with `correct` null, so no counter reads it as a right answer, and
    the scheduler is not told about it.
  - Every step answer carries `stepReached` and `stepCorrect`, and procedure plans carry
    `stuckOnItem`. The stall is named, and so is the stuck count, as the ticket asks.
  - `procedureStepsRight` is derived from the log, like the other counters.
- **One deviation from the ticket's suggestion.** The ticket suggested overriding `answerKey`
  with the step's key. The asked step is read instead from the asking's own evidence
  (`procedureStep` on a `point-to-step` asking) into a separate `procedureStep` target.
  `answerKey` stays the whole answer, because the step hint's gate uses it to stop a hint
  giving the whole answer away. Overriding it would have pointed that guard at the wrong
  number.
- **Scenario.** `long-division-steps`: the whole answer wrong, steps 1 and 2 right, step 3
  wrong, step 4 right, then "39 r 1". The real policy plans step hints 1–4, `whole-answer`,
  then praise. The transcript names step 3 as the stall, with the stuck count rising to 2.
  Pinned in `scenario-files.test.ts`, with a rubric entry.

**Choice worth reviewing:** a _wrong_ step answer still counts as a wrong attempt on the skill,
as a wrong answer during a procedure did before. Only a _right_ step was kept out of the
scheduler.

## Why

P3-07 strand 3 made `procedure` items walk their steps: each stuck turn gets a hint at the
next step, and the answer is not revealed before every step has had a turn. The child still
answers the whole item each time, though. A right answer to "how many 4s go into 15?" is
graded against "39 r 1" and counts as wrong, and the step a child cannot do is inferred from
how far the hints got rather than measured.

## Scope

Keep the item open across a right step answer: the step hint becomes the answer target with
the step's own key (the ask evidence already allows a re-ask to override `answerKey`), a right
step is acknowledged and the next step asked, and the item closes on the final answer. The
`long-division` scenario gains a variant where the child gets steps 1 and 2 right and stalls on
step 3, and the session record names step 3.

## Acceptance

- A right step answer is graded right and moves to the next step, not to a new item.
- The stuck count and the step reached are both in the session record.
- The `REVEAL_BEFORE_STEPS` invariant and the procedure property test still hold.
