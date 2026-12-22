import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import { PHONICS_PATTERNS } from '@/curriculum/reading/phonics-patterns.data';
import { sightWordsThrough } from '@/curriculum/reading/sight-words.data';
import type { TaughtPatterns } from '@/types/reading';

import { decompose } from './decompose';
import { tokenize } from './normalize';

import { checkDecodable } from '.';

const FIXTURES = join(__dirname, '__fixtures__');

const fixtureSchema = z.strictObject({
  description: z.string(),
  taught: z.strictObject({ throughRung: z.number(), plus: z.array(z.string()).optional() }),
  cases: z.array(
    z.strictObject({
      text: z.string(),
      offending: z
        .array(
          z.strictObject({
            word: z.string(),
            requiredPattern: z.string(),
            positions: z.array(z.number()),
          }),
        )
        .optional(),
    }),
  ),
});

const fixtures = readdirSync(FIXTURES)
  .filter((file) => file.endsWith('.json'))
  .map((file) => ({
    file,
    ...fixtureSchema.parse(JSON.parse(readFileSync(join(FIXTURES, file), 'utf8'))),
  }));

/** As `taughtPatternsFor` would answer for a child taught every pattern up to `rung`. */
function taught(
  spec: Readonly<{ throughRung: number; plus?: readonly string[] | undefined }>,
): TaughtPatterns {
  const extra = new Set(spec.plus ?? []);
  const patterns = PHONICS_PATTERNS.filter(
    (pattern) => pattern.rung <= spec.throughRung || extra.has(pattern.code),
  ).map((pattern) => ({ ...pattern, id: pattern.code }));
  return { patterns, sightWords: sightWordsThrough(spec.throughRung), rung: spec.throughRung };
}

describe('checkDecodable fixtures (P4-02)', () => {
  it('cover at least 200 words, every rung and every edge case file', () => {
    const words = fixtures.flatMap((fixture) =>
      fixture.cases.flatMap((item) => tokenize(item.text)),
    );
    expect(words.length).toBeGreaterThanOrEqual(200);
    expect(new Set(fixtures.map((fixture) => fixture.taught.throughRung))).toEqual(
      new Set([0, 1, 2, 3, 4, 5, 6]),
    );
    expect(fixtures.map((fixture) => fixture.file)).toEqual(
      expect.arrayContaining([
        'cvc-only.json',
        'cvce-mixed.json',
        'sight-words.json',
        'proper-nouns.json',
        'contractions.json',
      ]),
    );
  });

  describe.each(fixtures)('$file', ({ taught: spec, cases }) => {
    it.each(cases)('"$text"', ({ text, offending }) => {
      const verdict = checkDecodable({ text, taught: taught(spec) });
      expect(verdict).toEqual(offending === undefined ? { ok: true } : { ok: false, offending });
    });
  });
});

describe('the filter, as the ticket states it (P4-02)', () => {
  it('reads the longest grapheme first: "ship" is sh-i-p, never s-h-i-p', () => {
    expect(decompose('ship')?.map((unit) => unit.text)).toEqual(['sh', 'i', 'p']);
    expect(decompose('night')?.map((unit) => unit.text)).toEqual(['n', 'igh', 't']);
  });

  it('names a word outside the taught set, the pattern it needs and where it is', () => {
    expect(checkDecodable({ text: 'Sam had a fish.', taught: taught({ throughRung: 1 }) })).toEqual(
      {
        ok: false,
        offending: [{ word: 'fish', requiredPattern: 'DIGRAPH_SH', positions: [3] }],
      },
    );
  });

  it('answers synchronously, with nothing to wait on', () => {
    const verdict: unknown = checkDecodable({ text: 'cat', taught: taught({ throughRung: 1 }) });
    expect(verdict).not.toBeInstanceOf(Promise);
  });

  it('imports nothing that can reach a database, a model or the network', () => {
    const sources = readdirSync(__dirname).filter(
      (file) => file.endsWith('.ts') && !file.endsWith('.test.ts'),
    );
    for (const file of sources) {
      const source = readFileSync(join(__dirname, file), 'utf8');
      expect(source, file).not.toMatch(/from '@\/(db|ai|repositories|services|lib\/logger)/);
      expect(source, file).not.toMatch(/\bfetch\(|node:(fs|net|http)/);
    }
  });

  it('checks a 200-word passage in under 5 ms at p99', () => {
    const sentence = 'The big red fox ran to the den and hid in a box. ';
    const text = sentence.repeat(Math.ceil(200 / tokenize(sentence).length));
    const spec = taught({ throughRung: 6 });
    const times: number[] = [];
    for (let run = 0; run < 200; run += 1) {
      const started = performance.now();
      checkDecodable({ text, taught: spec });
      times.push(performance.now() - started);
    }
    times.sort((left, right) => left - right);
    expect(tokenize(text).length).toBeGreaterThanOrEqual(200);
    expect(times[Math.floor(times.length * 0.99)]).toBeLessThan(5);
  });
});
