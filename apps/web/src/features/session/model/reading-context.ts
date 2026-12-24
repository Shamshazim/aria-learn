import { createContext } from 'react';

/**
 * P4-08: the child's words so far in what they are saying now, for the passage reader.
 *
 * A context rather than a prop because the reader sits several renderers deep — layout, move
 * view, band renderer, card — and none of those in between has any use for it. The layout
 * provides it from the live voice; without a voice it stays empty and nothing is highlighted.
 */
export const ReadingHearingContext = createContext('');
