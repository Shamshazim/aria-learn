import { createHash } from 'node:crypto';

import type { Band } from '@aria/shared';

import type { TaughtPatterns } from '@/types/reading';

/**
 * P4-03: every child with the same taught set shares the same verified passages
 * (`master-plan.md` §4.5). The key is the set, not the child: sorted pattern codes, the sight
 * word rung, the pattern to feature, the band and its length bucket. Order of teaching does
 * not change it; a different set always does.
 */
export const LENGTH_BUCKETS: Readonly<Record<Band, Readonly<{ min: number; max: number }>>> = {
  early: { min: 12, max: 30 },
  middle: { min: 40, max: 80 },
  senior: { min: 40, max: 80 },
};

export function passageCacheKey(taught: TaughtPatterns, target: string, band: Band): string {
  const codes = [...new Set(taught.patterns.map((pattern) => pattern.code))].sort();
  const bucket = LENGTH_BUCKETS[band];
  const material = [
    `patterns:${codes.join(',')}`,
    `sight:${String(taught.rung)}`,
    `target:${target}`,
    `band:${band}`,
    `length:${String(bucket.min)}-${String(bucket.max)}`,
  ].join('|');
  return createHash('sha256').update(material).digest('hex');
}
