import { describe, expect, it } from 'vitest';

import { faceFor } from './subject-face';

describe('the face a subject wears on the picker', () => {
  it('gives History-Social Science its own face, not science’s', () => {
    expect(faceFor('History-Social Science')).toMatchObject({
      emoji: '🌍',
      note: 'People, places and what happened.',
    });
    expect(faceFor('Science')).toMatchObject({ emoji: '🔬' });
  });

  it('keeps writing ahead of English, and adventures ahead of maths', () => {
    expect(faceFor('English Writing').emoji).toBe('✏️');
    expect(faceFor('English Reading').emoji).toBe('📖');
    expect(faceFor('Math Adventures').emoji).toBe('🧭');
    expect(faceFor('Mathematics').emoji).toBe('🧮');
  });
});
