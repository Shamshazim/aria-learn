import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { ConsentStep } from '@/features/account/components/ConsentStep';

describe('the consent card check step (P0-28)', () => {
  it('says why, what it costs and where the card goes, then hands off to Stripe', async () => {
    const onConfirm = vi.fn();
    render(<ConsentStep busy={false} checking={false} onConfirm={onConfirm} />);

    const step = screen.getByRole('region', { name: /grown-up/u });
    expect(step).toHaveTextContent('COPPA');
    expect(step).toHaveTextContent('refunded straight away');
    expect(step).toHaveTextContent('go to Stripe, never to us');
    await userEvent.click(screen.getByRole('button', { name: 'Confirm with a card' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('shows that it is checking instead of offering a second payment', () => {
    render(<ConsentStep busy={false} checking onConfirm={() => undefined} />);

    expect(screen.getByRole('status')).toHaveTextContent('Checking your card');
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});
