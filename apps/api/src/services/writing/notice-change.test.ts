import { describe, expect, it } from 'vitest';

import { createQualityGate } from '@/quality';
import { passesGate } from '@/services/content/generate-text';

import { obviousFocus } from './focus-taxonomy';
import { noticeChange } from './notice-change';
import { analyseWriting } from './text-analysis';

/**
 * P4-07: the acknowledgement names the change the code counted. No model is involved anywhere
 * in this file, which is the ticket's proof that the acknowledgement does not depend on one.
 */
const gate = createQualityGate(() => ({ safe: true, categories: [] }));

describe('noticeChange (P4-07)', () => {
  it('names how many sentences start differently once the starts change', () => {
    const noticed = noticeChange({
      focus: 'sentence_starts',
      draft: 'I like dogs. I like cats. I like fish.',
      revision: 'I like dogs. Cats are fun too. Fish swim all day.',
      attempts: 0,
    });
    expect(noticed).toEqual({
      acknowledgement: 'Your sentences start 3 different ways now.',
      noticedChange: true,
      next: 'done',
    });
  });

  it('notices every sentence ending with a period, counted from the text', () => {
    expect(
      noticeChange({
        focus: 'ending_punctuation',
        draft: 'My dog is big',
        revision: 'My dog is big. He runs fast.',
        attempts: 0,
      }),
    ).toMatchObject({
      acknowledgement: 'Every sentence has an ending mark now.',
      noticedChange: true,
    });
  });

  it('counts the words a detail added', () => {
    expect(
      noticeChange({
        focus: 'add_detail',
        draft: 'I saw a dog.',
        revision: 'I saw a big brown dog by the lake.',
        attempts: 0,
      }).acknowledgement,
    ).toBe('You added 5 words, and they help me picture it.');
  });

  it('offers the one thing once more after a rewrite that changed nothing, then moves on', () => {
    const draft = 'I like dogs. I like cats. I like fish.';
    expect(
      noticeChange({ focus: 'sentence_starts', draft, revision: `${draft} `, attempts: 0 }),
    ).toEqual({
      acknowledgement: 'You kept it the same. Want to try the one thing?',
      noticedChange: false,
      next: 'retry',
    });
    expect(
      noticeChange({ focus: 'sentence_starts', draft, revision: draft, attempts: 1 }),
    ).toMatchObject({
      noticedChange: false,
      next: 'switch',
    });
  });

  it('acknowledges a rewrite that missed the focus by what changed, and closes the loop', () => {
    expect(
      noticeChange({
        focus: 'sentence_starts',
        draft: 'I like dogs. I like cats. I like fish.',
        revision: 'I like big dogs. I like cats. I like fish.',
        attempts: 0,
      }),
    ).toEqual({
      acknowledgement: 'You changed one word. Thank you for trying it.',
      noticedChange: false,
      next: 'done',
    });
  });

  it('notices a new ending for the ending focus', () => {
    expect(
      noticeChange({
        focus: 'ending',
        draft: 'We went to the park. We played.',
        revision: 'We went to the park. We played. Then we went home tired and happy.',
        attempts: 0,
      }),
    ).toMatchObject({ acknowledgement: 'You changed how your writing ends.', noticedChange: true });
  });

  it('says only things that pass the P0-18 gate', () => {
    const rewrites: readonly (readonly [
      Parameters<typeof noticeChange>[0]['focus'],
      string,
      string,
    ])[] = [
      ['sentence_starts', 'I ran. I hid. I won.', 'I ran. Then I hid. At last we won.'],
      ['ending_punctuation', 'My dog is big', 'My dog is big.'],
      ['capital_start', 'my dog is big. he runs.', 'My dog is big. He runs.'],
      ['add_detail', 'I saw a dog.', 'I saw a big dog.'],
      ['linking_words', 'I ran. I hid.', 'I ran because I hid.'],
      ['beginning', 'We played. It was fun.', 'Last week we played. It was fun.'],
      ['word_choice', 'The dog was nice.', 'The dog was gentle.'],
      ['sentence_starts', 'I ran. I hid. I won.', 'I ran. I hid. I won.'],
    ];
    for (const [focus, draft, revision] of rewrites) {
      for (const attempts of [0, 1]) {
        const { acknowledgement } = noticeChange({ focus, draft, revision, attempts });
        expect(
          passesGate(gate, acknowledgement, 'middle', { generated: false }),
          acknowledgement,
        ).toBe(true);
      }
    }
  });
});

describe('the obvious focus (P4-07)', () => {
  it('finds the note a reader would pick without a model', () => {
    const focus = (text: string, rung: Parameters<typeof obviousFocus>[2] = 'WR.SENTENCES') =>
      obviousFocus(analyseWriting(text), 'middle', rung)?.id ?? null;
    expect(focus('i like dogs and cats and fish and birds')).toBe('ending_punctuation');
    expect(focus('my dog is big. it runs fast. it is fun.')).toBe('capital_start');
    expect(focus('I like dogs. I like cats. I like fish. I like birds.')).toBe('sentence_starts');
    expect(focus('Dogs are fun to play with in the park.', 'WR.PARAGRAPH')).toBe(
      'one_sentence_paragraph',
    );
    expect(focus('I saw a dog.')).toBe('add_detail');
    expect(
      focus(
        'Our dog Max is fun. Max runs in the park with a ball. When we get home Max sleeps by the door.',
      ),
    ).toBe('repeated_word');
  });
});
