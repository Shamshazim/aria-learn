import { describe, expect, it } from 'vitest';

import { createInventoryService } from '@/curriculum';
import { READING_ENTRY_SKILLS, READING_SKILLS } from '@/curriculum/inventory/reading.skills';
import { validateSkillGraph } from '@/curriculum/validate';

import { validatePhonicsLadder } from './ladder';
import { PHONICS_PATTERNS } from './phonics-patterns.data';
import { SIGHT_WORDS, sightWordsThrough } from './sight-words.data';

const SKILLS = createInventoryService().listSkills();

describe('the reading skills (P4-01)', () => {
  it('are the sixteen the ladder names, and no others', () => {
    expect(READING_SKILLS.map((skill) => skill.code).sort()).toEqual([
      'CMP.INFER',
      'CMP.PREDICT',
      'CMP.RETELL',
      'FL.WCPM.30',
      'FL.WCPM.60',
      'FL.WCPM.90',
      'PA.BLEND',
      'PA.FIRST_SOUND',
      'PA.RHYME',
      'PA.SYLLABLE',
      'PH.BLEND',
      'PH.CVC',
      'PH.DIGRAPH',
      'PH.LETTER_SOUND',
      'PH.SILENT_E',
      'PH.VOWEL_TEAM',
    ]);
  });

  it('give every skill a prerequisite except where the ladder starts', () => {
    const entries: readonly string[] = READING_ENTRY_SKILLS;
    for (const skill of READING_SKILLS) {
      expect(skill.prerequisites.length > 0, skill.code).toBe(!entries.includes(skill.code));
    }
  });

  it('keeps the six already taught under their lessons, and the new rungs without one', () => {
    const taught = READING_SKILLS.filter((skill) => skill.lessonRef !== null);
    expect(taught.map((skill) => skill.code).sort()).toEqual([
      'CMP.RETELL',
      'FL.WCPM.60',
      'PA.BLEND',
      'PA.RHYME',
      'PH.CVC',
      'PH.SILENT_E',
    ]);
  });

  it('refuses a prerequisite cycle, naming its path', () => {
    const looped = READING_SKILLS.map((skill) =>
      skill.code === 'PA.RHYME' ? { ...skill, prerequisites: ['PH.CVC'] } : skill,
    );
    expect(() => {
      validateSkillGraph(looped);
    }).toThrow(/cycle: .*PA\.RHYME.*->.*PH\.CVC/);
  });
});

describe('the phonics patterns (P4-01)', () => {
  it('climb six rungs with at least forty patterns, every rung used', () => {
    expect(PHONICS_PATTERNS.length).toBeGreaterThanOrEqual(40);
    expect([...new Set(PHONICS_PATTERNS.map((pattern) => pattern.rung))]).toEqual([
      1, 2, 3, 4, 5, 6,
    ]);
  });

  it('pass the ladder check against the real inventory', () => {
    expect(() => {
      validatePhonicsLadder(PHONICS_PATTERNS, SKILLS);
    }).not.toThrow();
  });

  it('refuses a code listed twice, a skill that is not a reading skill, and a step down', () => {
    const [first, second] = PHONICS_PATTERNS;
    if (first === undefined || second === undefined) throw new Error('no patterns');
    expect(() => {
      validatePhonicsLadder([first, { ...second, code: first.code }], SKILLS);
    }).toThrow(/listed twice/);
    expect(() => {
      validatePhonicsLadder([{ ...first, skillCode: 'ADD.FACT.10' }], SKILLS);
    }).toThrow(/not a reading skill/);
    expect(() => {
      validatePhonicsLadder(
        [
          { ...first, rung: 2 },
          { ...second, rung: 1 },
        ],
        SKILLS,
      );
    }).toThrow(/comes after/);
  });
});

describe('the sight words (P4-01)', () => {
  it('are lower case and each on one rung only', () => {
    const all = Object.values(SIGHT_WORDS).flat();
    expect(all.every((word) => word === word.toLowerCase())).toBe(true);
    expect(new Set(all).size).toBe(all.length);
  });

  it('are released a rung at a time', () => {
    expect(sightWordsThrough(0)).toEqual(SIGHT_WORDS[0]);
    expect(sightWordsThrough(2)).toEqual([...SIGHT_WORDS[0], ...SIGHT_WORDS[1], ...SIGHT_WORDS[2]]);
    expect(sightWordsThrough(0)).toContain('said');
  });
});
