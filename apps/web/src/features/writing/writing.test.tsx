import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';

import type { WritingResponse } from '@aria/shared';

import { ApiError } from '@/api/errors';
import { stubSession } from '@/features/session/__fixtures__/session.fixture';
import { MiddleLayout } from '@/features/session/layouts/MiddleLayout';
import { SeniorLayout } from '@/features/session/layouts/SeniorLayout';
import type { WritingApi } from '@/features/writing/api/writing.api';
import { WritingCoach } from '@/features/writing/components/WritingCoach';
import { INITIAL_WRITING, reduceWriting } from '@/features/writing/model/writing-state';

const WRITING_ID = '00000000-0000-4000-8000-000000000009';
const PROMPT: WritingResponse = {
  kind: 'prompt',
  promptId: 'sentences-place',
  prompt: 'Write three sentences about a place you like to visit.',
  skillCode: 'WR.SENTENCES',
};
const NOTE: WritingResponse = {
  kind: 'note',
  writingId: WRITING_ID,
  focus: 'sentence_starts',
  note: 'Try starting one sentence with a new word.',
  reason: 'New starts make your writing more fun to read.',
};

function fakeApi(
  overrides: Partial<WritingApi> = {},
): WritingApi & { revision: ReturnType<typeof vi.fn> } {
  return {
    prompt: vi.fn(() => Promise.resolve(PROMPT)),
    draft: vi.fn(() => Promise.resolve(NOTE)),
    revision: vi.fn(() =>
      Promise.resolve<WritingResponse>({
        kind: 'acknowledged',
        writingId: WRITING_ID,
        acknowledgement: 'Your sentences start 3 different ways now.',
        noticedChange: true,
        next: 'done',
      }),
    ),
    ...overrides,
  } as WritingApi & { revision: ReturnType<typeof vi.fn> };
}

async function writeDraft(text: string): Promise<void> {
  const box = await screen.findByRole('textbox', { name: /a place you like to visit/ });
  fireEvent.change(box, { target: { value: text } });
  fireEvent.click(screen.getByRole('button', { name: 'Send to Aria' }));
}

describe('the writing coach (P4-07)', () => {
  it('runs write → one note → rewrite → be noticed, starting the rewrite from the draft', async () => {
    const api = fakeApi();
    render(<WritingCoach api={api} band="middle" sessionId="session-1" />);
    const draft = 'I like the park. I like the swings. I like the pond.';
    await writeDraft(draft);

    expect(
      await screen.findByText('Try starting one sentence with a new word.'),
    ).toBeInTheDocument();
    expect(screen.getByText('New starts make your writing more fun to read.')).toBeInTheDocument();
    expect(screen.getByText(draft)).toBeInTheDocument();
    expect(screen.getAllByRole('heading', { name: 'One idea from Aria' })).toHaveLength(1);

    fireEvent.click(screen.getByRole('button', { name: 'Try it' }));
    const rewrite = screen.getByRole('textbox');
    expect(rewrite).toHaveValue(draft);
    fireEvent.change(rewrite, {
      target: { value: 'I like the park. Swings are fun. The pond is big.' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Send my new version' }));

    expect(
      await screen.findByText('Your sentences start 3 different ways now.'),
    ).toBeInTheDocument();
    expect(api.revision).toHaveBeenCalledWith(
      'session-1',
      WRITING_ID,
      'I like the park. Swings are fun. The pond is big.',
    );
  });

  it('keeps every word and says so gently when the writing is too long', async () => {
    const api = fakeApi({
      draft: vi.fn(() => Promise.reject(new ApiError('http', 'WRITING_TOO_LONG', 413))),
    });
    render(<WritingCoach api={api} band="senior" sessionId="session-1" />);
    await writeDraft('A long story.');
    expect(await screen.findByText(/Every word you typed is still here/)).toBeInTheDocument();
    expect(screen.getByRole('textbox')).toHaveValue('A long story.');
  });

  it('will not send over the box limit, and never cuts the text', async () => {
    render(<WritingCoach api={fakeApi()} band="middle" sessionId="session-1" />);
    const box = await screen.findByRole('textbox', { name: /a place you like to visit/ });
    fireEvent.change(box, { target: { value: 'a'.repeat(401) } });
    expect(screen.getByRole('button', { name: 'Send to Aria' })).toBeDisabled();
    expect(box).toHaveValue('a'.repeat(401));
    expect(screen.getByText('401 / 400')).toBeInTheDocument();
  });

  it('shows the fixed response and no note when the writing set off the crisis check', async () => {
    const api = fakeApi({
      draft: vi.fn(() =>
        Promise.resolve<WritingResponse>({
          kind: 'crisis',
          writingId: WRITING_ID,
          say: 'I am really glad you told me.',
        }),
      ),
    });
    render(<WritingCoach api={api} band="middle" sessionId="session-1" />);
    await writeDraft('Something hard happened.');
    expect(await screen.findByText('I am really glad you told me.')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'One idea from Aria' })).toBeNull();
  });

  it('offers the one thing again after a rewrite that changed nothing', () => {
    let state = reduceWriting(INITIAL_WRITING, { kind: 'answered', response: PROMPT });
    state = reduceWriting(state, { kind: 'answered', response: NOTE, sent: 'Same words.' });
    state = reduceWriting(state, { kind: 'try-it' });
    state = reduceWriting(state, {
      kind: 'answered',
      response: {
        kind: 'acknowledged',
        writingId: WRITING_ID,
        acknowledgement: 'You kept it the same. Want to try the one thing?',
        noticedChange: false,
        next: 'retry',
      },
    });
    expect(state.step).toMatchObject({ kind: 'noticed', again: true, draft: 'Same words.' });
  });
});

describe('where the writing coach appears (P4-07)', () => {
  it('sits beside the lesson in the middle and senior layouts when given a writing session', async () => {
    for (const Layout of [MiddleLayout, SeniorLayout]) {
      const { unmount } = render(
        <MemoryRouter>
          <Layout
            session={stubSession()}
            voice="ready"
            writing={{ api: fakeApi(), sessionId: 'session-1' }}
          />
        </MemoryRouter>,
      );
      expect(await screen.findByRole('region', { name: 'Writing with Aria' })).toBeInTheDocument();
      unmount();
    }
  });

  it('is absent without a writing session, and the early layout has no way to show it', () => {
    render(
      <MemoryRouter>
        <MiddleLayout session={stubSession()} voice="ready" />
      </MemoryRouter>,
    );
    expect(screen.queryByRole('region', { name: 'Writing with Aria' })).toBeNull();
    const early = readFileSync(join(__dirname, '../session/layouts/EarlyLayout.tsx'), 'utf8');
    expect(early).not.toMatch(/WritingCoach|features\/writing/);
  });
});

describe('the writing coach request', () => {
  it('waits for the API before showing the box', async () => {
    render(<WritingCoach api={fakeApi()} band="middle" sessionId="session-1" />);
    expect(screen.getByText('Getting your writing idea…')).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByRole('textbox')).toBeInTheDocument();
    });
  });
});
