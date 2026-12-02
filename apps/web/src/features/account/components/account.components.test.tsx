import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { DISCLOSURE, TRIAL } from '@/features/account/__fixtures__/account.fixture';
import { DisclosureStep } from '@/features/account/components/DisclosureStep';
import { PlanStep } from '@/features/account/components/PlanStep';
import { PlanSummary } from '@/features/account/components/PlanSummary';

describe('the disclosure step (X-02)', () => {
  it('names each service and what it receives, the child’s and the grown-up’s apart', () => {
    render(<DisclosureStep busy={false} disclosure={DISCLOSURE} onAccept={() => undefined} />);

    expect(screen.getByText('Groq')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /only see your details/u })).toBeInTheDocument();
    expect(screen.getByText(/Nothing about your child/u)).toBeInTheDocument();
    expect(screen.getByText('Age range')).toBeInTheDocument();
    expect(screen.getByText(`Version ${DISCLOSURE.version}`)).toBeInTheDocument();
  });

  it('cannot be accepted until the grown-up ticks that they read it', async () => {
    const onAccept = vi.fn();
    render(<DisclosureStep busy={false} disclosure={DISCLOSURE} onAccept={onAccept} />);
    const proceed = screen.getByRole('button', { name: 'Continue' });

    expect(proceed).toBeDisabled();
    await userEvent.click(screen.getByRole('checkbox', { name: /I have read this/u }));
    await userEvent.click(proceed);

    expect(onAccept).toHaveBeenCalledTimes(1);
  });
});

describe('the plans (X-02)', () => {
  it('shows both prices and the family facts, and passes the choice on', async () => {
    const onChoose = vi.fn();
    render(<PlanStep busy={false} onChoose={onChoose} />);

    expect(screen.getByText('$12.99 a month')).toBeInTheDocument();
    expect(screen.getByText('$99 a year')).toBeInTheDocument();
    expect(screen.getByText(/up to 3 children/u)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Choose yearly' }));
    expect(onChoose).toHaveBeenCalledWith('yearly');
  });
});

describe('the plan summary (X-02)', () => {
  const NOW = new Date('2026-12-05T10:00:00.000Z');

  it('counts the trial down, and offers no portal to a family that has not paid', () => {
    render(<PlanSummary billing={TRIAL} busy={false} now={NOW} onManage={() => undefined} />);

    expect(screen.getByRole('status')).toHaveTextContent('Free trial: 10 days left');
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('tells a family in grace what to do, and lets them manage the card', () => {
    const late = {
      ...TRIAL,
      plan: 'monthly' as const,
      status: 'past_due' as const,
      reason: 'grace',
      graceUntil: '2026-12-12T10:00:00.000Z',
    };
    render(<PlanSummary billing={late} busy={false} now={NOW} onManage={() => undefined} />);

    expect(screen.getByRole('status')).toHaveTextContent(/did not go through.*update your card/u);
    expect(screen.getByRole('button', { name: /Manage card/u })).toBeInTheDocument();
  });

  it('says nothing was deleted when a plan has ended', () => {
    const ended = { ...TRIAL, status: 'expired' as const, entitled: false, reason: 'trial_ended' };
    render(<PlanSummary billing={ended} busy={false} now={NOW} onManage={() => undefined} />);

    expect(screen.getByRole('status')).toHaveTextContent('nothing has been deleted');
  });
});
