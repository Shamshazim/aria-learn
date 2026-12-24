import { render, screen } from '@testing-library/react';
import { run as axeRun } from 'axe-core';
import { afterEach, describe, expect, it } from 'vitest';

import { PROTOCOL_VERSION, tutorMoveSchema, type Band, type TutorMove } from '@aria/shared';

import { ReadingHearingContext } from '@/features/session/model/reading-context';
import { MoveView } from '@/features/session/render/registry';

const PASSAGE = 'Sam has a red hat. The hat is on the mat.';
const BANDS: readonly Band[] = ['early', 'middle', 'senior'];

function readAloud(body = PASSAGE): TutorMove {
  return tutorMoveSchema.parse({
    id: 'listen-1',
    at: '2026-12-23T10:00:00.000Z',
    protocolVersion: PROTOCOL_VERSION,
    kind: 'LISTEN',
    purpose: 'read_aloud',
    expects: 'speech',
    speech: { text: 'Read this to me.' },
    display: [{ type: 'passage', body }],
  });
}

function shown(): TutorMove {
  return tutorMoveSchema.parse({
    id: 'say-1',
    at: '2026-12-23T10:00:00.000Z',
    protocolVersion: PROTOCOL_VERSION,
    kind: 'SAY',
    expects: 'none',
    speech: { text: 'Here is a story.' },
    display: [{ type: 'passage', body: PASSAGE }],
  });
}

function Reader(props: { band: Band; move: TutorMove; hearing: string }): React.JSX.Element {
  return (
    <ReadingHearingContext.Provider value={props.hearing}>
      <MoveView band={props.band} move={props.move} />
    </ReadingHearingContext.Provider>
  );
}

function current(container: HTMLElement): string | null {
  return container.querySelector('[data-word="current"]')?.textContent ?? null;
}

const originalMatchMedia = window.matchMedia.bind(window);

function prefersReducedMotion(reduce: boolean): void {
  window.matchMedia = (query: string) =>
    ({
      matches: reduce && query === '(prefers-reduced-motion: reduce)',
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }) as unknown as MediaQueryList;
}

afterEach(() => {
  window.matchMedia = originalMatchMedia;
});

describe('the passage reader (P4-08)', () => {
  it('shows the passage on the early read-aloud screen, above the microphone', () => {
    const view = render(<Reader band="early" hearing="" move={readAloud()} />);
    expect(view.container.querySelector('.passage-reader--early')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Talk to Aria' })).toBeInTheDocument();
  });

  it('follows the child word by word in every band', () => {
    for (const band of BANDS) {
      const view = render(<Reader band={band} hearing="" move={readAloud()} />);
      expect(current(view.container)).toBe('Sam');
      view.rerender(<Reader band={band} hearing="Sam has" move={readAloud()} />);
      expect(current(view.container)).toBe('a');
      view.rerender(<Reader band={band} hearing="Sam has a red hat" move={readAloud()} />);
      expect(current(view.container)).toBe('The');
      expect(view.container.querySelectorAll('[data-word="read"]')).toHaveLength(5);
      view.unmount();
    }
  });

  it('ignores what the voice heard before the passage appeared', () => {
    const view = render(<Reader band="middle" hearing="Sam has a red" move={readAloud()} />);
    expect(current(view.container)).toBe('Sam');
  });

  it('starts again from the first word on a new passage', () => {
    const view = render(<Reader band="middle" hearing="" move={readAloud()} />);
    view.rerender(<Reader band="middle" hearing="Sam has" move={readAloud()} />);
    view.rerender(<Reader band="middle" hearing="Sam has" move={readAloud('A big pig.')} />);
    expect(current(view.container)).toBe('A');
  });

  it('highlights nothing when the passage is only shown, not read aloud', () => {
    const view = render(<Reader band="middle" hearing="Sam has" move={shown()} />);
    expect(view.container.querySelector('[data-word]')).not.toBeInTheDocument();
    expect(view.container.querySelector('.passage-reader')).toBeInTheDocument();
  });

  it('gives a screen reader the passage once, as one paragraph', async () => {
    const view = render(<Reader band="senior" hearing="" move={readAloud()} />);
    expect(screen.getByText(PASSAGE)).toBeInTheDocument();
    expect(view.container.querySelector('.passage-reader__text')).toHaveAttribute(
      'aria-hidden',
      'true',
    );
    const result = await axeRun(view.container, {
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(result.violations).toEqual([]);
  });

  it('turns the highlight animation off for reduced motion', () => {
    prefersReducedMotion(true);
    const view = render(<Reader band="early" hearing="" move={readAloud()} />);
    expect(view.container.querySelector('.passage-reader')).toHaveAttribute(
      'data-motion',
      'reduced',
    );
    expect(current(view.container)).toBe('Sam');
  });
});
