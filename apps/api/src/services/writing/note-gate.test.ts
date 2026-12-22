import { describe, expect, it } from 'vitest';

import { createQualityGate } from '@/quality';
import { passesGate } from '@/services/content/generate-text';

import { FOCUSES } from './focus-taxonomy';
import { gradeTokens, noteFailures } from './note-gate';

/** P4-07: no note ever grades. Fifty ways a model has been seen, or could be, to slip one in. */
const BANNED_FORMS = [
  'You got an A.',
  'This is a B+ piece.',
  'That earns a C-.',
  'An A+ for effort.',
  'I would give this a B.',
  'It deserves an A.',
  'Your grade is high.',
  'This would be graded well.',
  'Good grades come from this.',
  'Your score went up.',
  'You scored well.',
  'Scoring this is easy.',
  'That is 10/10.',
  'I give it 8 / 10.',
  'You got 90% right.',
  'Ninety percent of it works.',
  'A high percentage of words are spelled right.',
  'Seven out of 10 sentences end well.',
  'That is four out of five.',
  'Three stars from me.',
  '5 stars!',
  'You earned points for this.',
  'One point for capitals.',
  'Full marks for spelling.',
  'Top marks here.',
  'Mark: 7.',
  'I rate this highly.',
  'My rating is high.',
  'This was rated well.',
  'Good job on this.',
  'This is good.',
  'That part is bad.',
  'You wrote it badly.',
  'Great sentence.',
  'Excellent ideas.',
  'Poor spelling here.',
  'This is perfect.',
  'That was terrible.',
  'Awful punctuation.',
  'Amazing work.',
  'That word is wrong.',
  'Incorrect capital here.',
  'Your best sentence is the first.',
  'The worst part is the end.',
  'It got worse at the end.',
  'You pass this one.',
  'You passed the test.',
  'This would fail.',
  'You failed to add an ending.',
  'This is level 3 writing.',
];

describe('the note gate (P4-07)', () => {
  it.each(BANNED_FORMS)('catches a grade in "%s"', (text) => {
    expect(gradeTokens(text).length).toBeGreaterThan(0);
    expect(noteFailures(text, 'It helps your reader.')).toContain('grades');
  });

  it('has fifty banned forms, as the ticket asks', () => {
    expect(BANNED_FORMS).toHaveLength(50);
  });

  it('refuses a note that is two things', () => {
    const reason = 'It helps your reader.';
    expect(noteFailures('Add a capital letter. Use a period at the end.', reason)).toContain(
      'not_one_thing',
    );
    expect(noteFailures('- Add a capital\n- Add a period', reason)).toContain('not_one_thing');
    expect(noteFailures('Add a capital letter; also check spelling.', reason)).toContain(
      'not_one_thing',
    );
    expect(noteFailures('Add a capital letter and also a period.', reason)).toContain(
      'not_one_thing',
    );
    expect(noteFailures('Add a capital letter.', 'It helps. It also looks neat.')).toContain(
      'not_one_thing',
    );
  });

  it('passes a note that is one thing with one reason', () => {
    expect(
      noteFailures(
        'Try starting one sentence with a new word.',
        'New starts make your writing more fun to read.',
      ),
    ).toEqual([]);
  });

  it('passes every reviewed note through both gates: one thing, no grades, and P0-18', () => {
    const gate = createQualityGate(() => ({ safe: true, categories: [] }));
    let checked = 0;
    for (const focus of FOCUSES) {
      expect(noteFailures(focus.note, focus.reason), focus.id).toEqual([]);
      for (const band of focus.bands) {
        expect(
          passesGate(gate, `${focus.note} ${focus.reason}`, band, { generated: false }),
          `${focus.id} ${band}`,
        ).toBe(true);
        checked += 1;
      }
    }
    expect(checked).toBe(FOCUSES.reduce((sum, focus) => sum + focus.bands.length, 0));
    expect(FOCUSES).toHaveLength(15);
  });
});
