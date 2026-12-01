/**
 * X-03 / P2-08: sound the browser would not start, started on the child's next natural tap.
 *
 * Safari, and Chrome without a prior gesture, refuse to play audio until the page has been
 * touched. The answer is not a "tap Aria to start" button — a child who has to be told to tap
 * before anything happens has already been made to wait. The session carries on, on screen,
 * and the next tap the child makes anyway (an answer, a choice) is the one that unlocks it.
 */
const UNLOCK_EVENTS = ['pointerdown', 'keydown'] as const;

/** Runs `start` once, on the first tap or key press; the returned function cancels it. */
export function unlockOnNextTap(target: EventTarget, start: () => Promise<void>): () => void {
  let done = false;
  const handler = (): void => {
    if (done) return;
    cancel();
    void start().catch(() => undefined);
  };
  const cancel = (): void => {
    done = true;
    for (const name of UNLOCK_EVENTS) target.removeEventListener(name, handler, true);
  };
  for (const name of UNLOCK_EVENTS) target.addEventListener(name, handler, true);
  return cancel;
}

type Resumable = Readonly<{ state: string; resume(): Promise<void> }>;

/**
 * iOS suspends an `AudioContext` when the tab is backgrounded. Resume it when the page is
 * visible again; where the browser still refuses, the next tap does it.
 */
export function resumeWhenVisible(
  page: EventTarget & Readonly<{ visibilityState: DocumentVisibilityState }>,
  context: Resumable,
): () => void {
  let pendingTap: (() => void) | null = null;
  const onVisibility = (): void => {
    if (page.visibilityState !== 'visible' || context.state !== 'suspended') return;
    context.resume().catch(() => {
      pendingTap?.();
      pendingTap = unlockOnNextTap(page, () => context.resume());
    });
  };
  page.addEventListener('visibilitychange', onVisibility);
  return () => {
    page.removeEventListener('visibilitychange', onVisibility);
    pendingTap?.();
  };
}
