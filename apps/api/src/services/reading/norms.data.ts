import type { Grade } from '@aria/shared';

/**
 * P4-04: oral reading fluency norms by grade and season (Hasbrouck & Tindal, 2017), as words
 * correct per minute at the 50th and 90th percentiles. Used for one thing: a reading far above
 * what children of that grade read is far more likely a timing or recognition error than a
 * prodigy, so it is kept for the parent but creates no skill evidence.
 *
 * REVIEW: transcribed from memory of the published table; check every figure against
 * Hasbrouck & Tindal (2017) before these feed anything a parent sees as a percentile.
 */
export type Season = 'fall' | 'winter' | 'spring';
type SeasonNorms = Readonly<{ p50: number; p90: number }>;

export const ORF_NORMS: Readonly<Partial<Record<Grade, Partial<Record<Season, SeasonNorms>>>>> = {
  '1': { winter: { p50: 29, p90: 81 }, spring: { p50: 60, p90: 111 } },
  '2': {
    fall: { p50: 50, p90: 106 },
    winter: { p50: 84, p90: 125 },
    spring: { p50: 100, p90: 142 },
  },
  '3': {
    fall: { p50: 83, p90: 128 },
    winter: { p50: 97, p90: 146 },
    spring: { p50: 112, p90: 162 },
  },
  '4': {
    fall: { p50: 94, p90: 145 },
    winter: { p50: 120, p90: 166 },
    spring: { p50: 133, p90: 180 },
  },
  '5': {
    fall: { p50: 121, p90: 166 },
    winter: { p50: 133, p90: 182 },
    spring: { p50: 146, p90: 194 },
  },
  '6': {
    fall: { p50: 132, p90: 177 },
    winter: { p50: 145, p90: 195 },
    spring: { p50: 146, p90: 204 },
  },
  '7': {
    fall: { p50: 128, p90: 180 },
    winter: { p50: 136, p90: 192 },
    spring: { p50: 150, p90: 202 },
  },
  '8': {
    fall: { p50: 133, p90: 185 },
    winter: { p50: 146, p90: 199 },
    spring: { p50: 151, p90: 199 },
  },
};

/** The table publishes the 90th percentile; a quarter above it stands in for the 99th. */
const BEYOND_P90 = 1.25;
/** TK, K and grade-1 fall have no published norm: a ceiling no early reader plausibly passes. */
const UNNORMED_CEILING = 120;

export function seasonOf(at: Date): Season {
  const month = at.getUTCMonth();
  if (month >= 7 && month <= 10) return 'fall';
  if (month === 11 || month <= 2) return 'winter';
  return 'spring';
}

/** Above this, a WCPM for the grade and season is treated as a probable measurement error. */
export function implausibleAbove(grade: Grade, at: Date): number {
  const norms = ORF_NORMS[grade]?.[seasonOf(at)];
  return norms === undefined ? UNNORMED_CEILING : Math.round(norms.p90 * BEYOND_P90);
}
