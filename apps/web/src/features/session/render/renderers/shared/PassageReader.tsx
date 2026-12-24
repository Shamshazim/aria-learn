import { useEffect, useMemo, useRef } from 'react';

import type { Band } from '@aria/shared';

import { useReadingHighlight } from '@/features/session/hooks/useReadingHighlight';
import { useReducedMotion } from '@/features/session/hooks/useReducedMotion';
import { passageTokens } from '@/features/session/render/renderers/shared/passage-highlight';

import '@/features/session/styles/reading.css';

type PassageReaderProps = Readonly<{
  band: Band;
  body: string;
  title?: string | undefined;
  /** True while Aria is listening to this passage read aloud; the highlight follows the child. */
  following: boolean;
}>;

/**
 * P4-08: a passage to read, with a highlight that keeps the reader's place.
 *
 * Each word is its own span so the highlight can sit on it, but those spans are decoration:
 * a screen reader gets the passage once, as one paragraph, not hundreds of fragments. A word
 * already read is never marked wrong — Aria's move afterwards carries the feedback.
 */
export function PassageReader(props: PassageReaderProps): React.JSX.Element {
  const tokens = useMemo(() => passageTokens(props.body), [props.body]);
  const next = useReadingHighlight(props.body, props.following);
  const reduced = useReducedMotion();
  const current = useRef<HTMLSpanElement>(null);
  useKeepInView(current, next, reduced);
  return (
    <figure
      className={`passage-reader passage-reader--${props.band}`}
      data-following={props.following ? 'true' : undefined}
      data-motion={reduced ? 'reduced' : 'full'}
    >
      {props.title === undefined ? null : (
        <figcaption className="passage-reader__title">{props.title}</figcaption>
      )}
      <p className="visually-hidden">{props.body}</p>
      <p aria-hidden="true" className="passage-reader__text">
        {tokens.map((token, index) =>
          token.word === null ? (
            token.text
          ) : (
            <span
              className="passage-word"
              data-word={stateOf(token.word, next)}
              key={`${String(index)}-${token.text}`}
              ref={token.word === next ? current : undefined}
            >
              {token.text}
            </span>
          ),
        )}
      </p>
    </figure>
  );
}

function stateOf(word: number, next: number | null): 'read' | 'current' | undefined {
  if (next === null) return undefined;
  if (word < next) return 'read';
  return word === next ? 'current' : undefined;
}

/**
 * A passage longer than the screen scrolls with the child: once the word they are on drops
 * below the top two thirds, it is brought up to the top third, so the next line is in view.
 */
function useKeepInView(
  current: React.RefObject<HTMLSpanElement | null>,
  next: number | null,
  reduced: boolean,
): void {
  useEffect(() => {
    const element = current.current;
    if (next === null || element === null) return;
    const top = element.getBoundingClientRect().top;
    const height = window.innerHeight;
    if (top >= 0 && top <= (height * 2) / 3) return;
    window.scrollBy({ top: top - height / 3, behavior: reduced ? 'auto' : 'smooth' });
  }, [current, next, reduced]);
}
