import { useContext, useState } from 'react';

import { ReadingHearingContext } from '@/features/session/model/reading-context';
import {
  READING_START,
  followReading,
  passageWords,
  type ReadingPosition,
} from '@/features/session/render/renderers/shared/passage-highlight';

type Tracked = Readonly<{
  body: string;
  /** The last draft folded in; a draft equal to it has nothing new. */
  last: string;
  position: ReadingPosition;
}>;

/**
 * P4-08: the index of the word the child is about to read, or `null` while not following.
 *
 * Whatever the voice heard before this passage appeared — the child's last answer — is where
 * following starts, not something to match: only drafts that arrive after it move the
 * highlight. A new passage starts again from its first word. State is adjusted during render,
 * React's pattern for state derived from a changing input, so there is no effect to run late.
 */
export function useReadingHighlight(body: string, following: boolean): number | null {
  const hearing = useContext(ReadingHearingContext);
  const [tracked, setTracked] = useState<Tracked>(() => fresh(body, hearing));
  if (tracked.body !== body) {
    setTracked(fresh(body, hearing));
  } else if (following && hearing !== tracked.last) {
    setTracked({
      body,
      last: hearing,
      position: followReading(passageWords(body), tracked.position, hearing),
    });
  }
  return following ? tracked.position.next : null;
}

function fresh(body: string, hearing: string): Tracked {
  return { body, last: hearing, position: READING_START };
}
