import { describe, expect, it } from 'vitest';

import { createInventoryService } from '@/curriculum';

const EXPECTED_CODES = [
  'ADD.3D',
  'ADD.FACT.10',
  'ADD.FACT.20',
  'ADD.REGROUP.2D',
  'CMP.RETELL',
  'DATA.MEAN',
  'DEC.ADD',
  'DEC.CMP',
  'DEC.PV',
  'DIV.FACT.10',
  'DIV.LONG',
  'EQN.ONE',
  'EQN.TWO',
  'EXP.EVAL',
  'EXP.ORDER',
  'FL.WCPM.60',
  'FRAC.ADD.LIKE',
  'FRAC.ADD.UNLIKE',
  'FRAC.COMPARE',
  'FRAC.DIV',
  'FRAC.EQUAL',
  'FRAC.EQUIV',
  'FRAC.MUL.WHOLE',
  'INT.ABS',
  'INT.ADD',
  'INT.CMP',
  'INT.MUL',
  'MEAS.AREA',
  'MEAS.CONV',
  'MEAS.MONEY',
  'MEAS.TIME',
  'MUL.2D1D',
  'MUL.FACT.10',
  'NUM.CMP.100',
  'NUM.CNT.20',
  'NUM.CNT.SKIP5',
  'NUM.PV.HUNDREDS',
  'NUM.PV.TENS',
  'NUM.RND.10',
  'PA.BLEND',
  'PA.RHYME',
  'PCT.OF',
  'PH.CVC',
  'PH.SILENT_E',
  'RAT.EQUIV',
  'RAT.PROP',
  'RAT.UNIT',
  'SUB.FACT.10',
  'SUB.REGROUP.2D',
  'WR.PARAGRAPH',
  'WR.SENTENCE',
  'WR.SHORT_PIECE',
  'WR.WORD',
] as const;

describe('curriculum inventory', () => {
  it('exposes the bounded authored inventory through one read interface', () => {
    const inventory = createInventoryService();

    expect(
      inventory
        .listAuthoredSkills()
        .map((skill) => skill.code)
        .sort(),
    ).toEqual(EXPECTED_CODES);
    expect(inventory.getSkill('ADD.REGROUP.2D')?.prerequisites).toEqual(['ADD.FACT.10']);
    expect(inventory.getSkill('NOT.A.SKILL')).toBeNull();
  });

  it('carries the legacy catalogue alongside, as skills the same reads resolve', () => {
    const inventory = createInventoryService();

    // 791 catalogue topics, P4-01's ten reading rungs and P4-07's two writing rungs, which
    // have no lesson note yet.
    expect(inventory.listSkills()).toHaveLength(EXPECTED_CODES.length + 791 + 10 + 2);
    expect(inventory.listSubjects().map((subject) => subject.id)).toEqual([
      'english-writing',
      'english-reading',
      'history-social-science',
      'mathematics',
      'math-adventures',
      'science',
    ]);
    expect(
      inventory
        .listTopics('science', '4')
        .map((skill) => skill.name)
        .slice(0, 2),
    ).toEqual(['Animal Groups', 'Habitats']);
    expect(inventory.getSkill('MATH.G4.U01.L01.T01')).toMatchObject({
      name: 'Place Value to Millions',
      band: 'middle',
      lessonRef: null,
    });
    expect(inventory.getLesson('MATH.G4.U01.L01.T01')).toBeNull();
    expect(inventory.listMisconceptions('MATH.G4.U01.L01.T01')).toEqual([]);
  });

  it('knows the topic after a catalogue topic, and that an authored skill has none', () => {
    const inventory = createInventoryService();

    expect(inventory.nextTopic('SCI.G4.U01.L01.T01')).toBe('SCI.G4.U01.L01.T02');
    expect(inventory.nextTopic('SCI.G4.U01.L01.T02')).toBe('SCI.G4.U01.L02.T01');
    const grade4Science = inventory.listTopics('science', '4');
    const last = grade4Science.at(-1);
    expect(last).toBeDefined();
    expect(inventory.nextTopic(last?.code ?? '')).toBeNull();
    expect(inventory.nextTopic('ADD.REGROUP.2D')).toBeNull();
    expect(inventory.nextTopic('NOT.A.SKILL')).toBeNull();
  });

  it.each(['ADD.REGROUP.2D', 'FRAC.COMPARE', 'PH.SILENT_E'])(
    'provides a detectable misconception and remediation for %s',
    (skillCode) => {
      const misconceptions = createInventoryService().listMisconceptions(skillCode);

      expect(misconceptions.length).toBeGreaterThan(0);
      expect(misconceptions[0]?.signature).not.toBe('');
      expect(misconceptions[0]?.remediation).not.toBe('');
    },
  );
});
