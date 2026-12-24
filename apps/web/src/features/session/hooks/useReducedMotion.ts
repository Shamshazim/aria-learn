import { useSyncExternalStore } from 'react';

const QUERY = '(prefers-reduced-motion: reduce)';

/**
 * True when the child's device asks for less motion. The passage highlight then stops sliding
 * between words and stays a still underline; it is read here rather than only in CSS so the
 * reader can also stop smooth scrolling, which a stylesheet alone cannot reach.
 */
export function useReducedMotion(): boolean {
  return useSyncExternalStore(subscribe, snapshot, () => false);
}

function subscribe(onChange: () => void): () => void {
  const media = window.matchMedia(QUERY);
  media.addEventListener('change', onChange);
  return () => {
    media.removeEventListener('change', onChange);
  };
}

function snapshot(): boolean {
  return window.matchMedia(QUERY).matches;
}
