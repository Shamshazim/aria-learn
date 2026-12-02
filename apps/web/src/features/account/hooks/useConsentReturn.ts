import { useEffect, useState } from 'react';

/**
 * P0-28: the parent is back from Stripe's card check. Its webhook usually lands within a second
 * or two of the redirect, but not always before it, so the page asks again a few times rather
 * than showing "not confirmed" to a parent who has just paid.
 */
const ATTEMPTS = 10;
const INTERVAL_MS = 2_000;

export function useConsentReturn(
  input: Readonly<{ returned: boolean; consented: boolean | null; refresh(): Promise<void> }>,
): boolean {
  const { returned, consented, refresh } = input;
  const [attempts, setAttempts] = useState(0);
  const waiting = returned && consented !== true && attempts < ATTEMPTS;
  useEffect(() => {
    if (!waiting) return undefined;
    const timer = window.setTimeout(() => {
      void refresh().finally(() => {
        setAttempts((count) => count + 1);
      });
    }, INTERVAL_MS);
    return () => {
      window.clearTimeout(timer);
    };
  }, [attempts, refresh, waiting]);
  return waiting;
}
