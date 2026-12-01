import type { Band } from '@aria/shared';

export const CONNECTION_FAILURE_COPY: Readonly<Record<Band, string>> = {
  early: 'Aria needs the internet. Ask a grown-up to check it, then try again.',
  middle: "Aria can't reach her brain right now. Check the internet and try again in a minute.",
  senior: "Aria can't reach her brain right now. Check the internet and try again in a minute.",
};

/** An answer that never reached Aria. Not the internet: that has its own sentence above. */
export const DELIVERY_FAILURE_COPY: Readonly<Record<Band, string>> = {
  early: "That didn't go through. Try again!",
  middle: "That didn't go through — try again.",
  senior: "That didn't go through — try again.",
};

/**
 * X-02: the family cannot start a session now (a trial that ended, a payment that failed). The
 * child is told only that Aria is not here and that a grown-up can help: never a price, never a
 * plan, never anything that sounds like their fault.
 */
export const NOT_NOW_COPY: Readonly<Record<Band, string>> = {
  early: 'Aria is not here right now. A grown-up can help.',
  middle: "Aria isn't available right now. A grown-up can help.",
  senior: "Aria isn't available right now. A grown-up can sort it out.",
};
