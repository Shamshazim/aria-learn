import { pino } from 'pino';
import { describe, expect, it, vi } from 'vitest';

import type { Subscription } from '@/billing/billing.types';
import { createGmailSender } from '@/notifications/adapters/gmail.adapter';
import { EmailSendError, type EmailSender } from '@/notifications/email.port';
import {
  createPaymentFailedNotifier,
  paymentFailedEmail,
} from '@/notifications/payment-failed.notifier';

const GMAIL = { user: 'aria.family@gmail.com', appPassword: 'abcdefghijklmnop' };

describe('the Gmail sender', () => {
  it('connects to Gmail over TLS with the app password, and sends as the account', async () => {
    const sendMail = vi.fn(() => Promise.resolve({}));
    const createTransport = vi.fn(() => ({ sendMail }));
    const sender = createGmailSender({ fromName: 'Aria Learn', gmail: GMAIL }, createTransport);

    await sender.send({ to: 'grown.up@example.test', subject: 'Hi', text: 'Body' });

    expect(createTransport).toHaveBeenCalledWith({
      host: 'smtp.gmail.com',
      port: 465,
      secure: true,
      auth: { user: GMAIL.user, pass: GMAIL.appPassword },
    });
    expect(sendMail).toHaveBeenCalledWith({
      from: '"Aria Learn" <aria.family@gmail.com>',
      to: 'grown.up@example.test',
      subject: 'Hi',
      text: 'Body',
    });
  });

  it('fails without repeating the address Gmail echoed back, even in what the log prints', async () => {
    // nodemailer's shape: the address in the message, the rejected list and Gmail's response.
    const smtp = Object.assign(new Error('550 5.1.1 <grown.up@example.test> rejected'), {
      code: 'EENVELOPE',
      responseCode: 550,
      rejected: ['grown.up@example.test'],
      response: '550 5.1.1 <grown.up@example.test> no such user',
    });
    const sendMail = vi.fn(() => Promise.reject(smtp));
    const sender = createGmailSender({ fromName: 'Aria Learn', gmail: GMAIL }, () => ({
      sendMail,
    }));

    const error = await sender
      .send({ to: 'grown.up@example.test', subject: 'Hi', text: 'Body' })
      .catch((caught: unknown) => caught);

    const printed: string[] = [];
    pino({}, { write: (line: string) => printed.push(line) }).error({ err: error }, 'failed');

    expect(error).toBeInstanceOf(EmailSendError);
    expect(String(error)).toContain('EENVELOPE 550');
    expect(printed.join('')).not.toContain('grown.up');
  });
});

describe('the payment-failed email (X-02)', () => {
  it('says what happened, the date lessons carry on until, where to fix it, and that nothing is deleted', () => {
    const email = paymentFailedEmail({
      graceUntil: new Date('2026-12-09T10:00:00.000Z'),
      billingUrl: 'https://parents.aria.test/parent/billing',
    });

    expect(email.subject).toBe('Your Aria payment didn’t go through');
    expect(email.text).toContain('Lessons keep working until Wednesday, December 9');
    expect(email.text).toContain('https://parents.aria.test/parent/billing');
    expect(email.text).toContain('Nothing has been deleted');
    expect(email.text).toContain('the only email');
    // A yearly plan fails once a year, so the email never says "this month's".
    expect(email.text).not.toMatch(/month/u);
  });
});

describe('telling the parent once', () => {
  const failed: Subscription = {
    id: 'sub-1',
    parentId: 'parent-1',
    provider: 'stripe',
    providerCustomerId: 'cus_1',
    providerSubscriptionId: 'sub_1',
    plan: 'monthly',
    status: 'past_due',
    childLimit: 3,
    trialEndsAt: null,
    currentPeriodEnd: null,
    pastDueSince: new Date('2026-12-02T10:00:00.000Z'),
    canceledAt: null,
    providerEventAt: null,
  };
  const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };

  function notifier(email: EmailSender, address: string | null = 'grown.up@example.test') {
    return createPaymentFailedNotifier({
      email,
      parents: {
        findById: () =>
          Promise.resolve({
            id: 'parent-1',
            email: address,
            supabaseUserId: null,
            displayName: 'Parent',
            createdAt: new Date(),
          }),
      },
      graceDays: 7,
      billingUrl: 'https://parents.aria.test/parent/billing',
      logger,
    });
  }

  it('emails the parent, with the grace measured from the first failure', async () => {
    const send = vi.fn(() => Promise.resolve());
    await notifier({ send })(failed);

    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'grown.up@example.test',
        text: expect.stringContaining('Wednesday, December 9') as unknown,
      }),
    );
  });

  it('sends nothing to a parent with no address, and says so in the log', async () => {
    const send = vi.fn(() => Promise.resolve());
    await notifier({ send }, null)(failed);

    expect(send).not.toHaveBeenCalled();
    expect(logger.warn).toHaveBeenCalled();
  });

  it('never throws: a failed email is logged, and the payment state stays true', async () => {
    const send = vi.fn(() => Promise.reject(new EmailSendError('down')));

    await expect(notifier({ send })(failed)).resolves.toBeUndefined();
    expect(logger.error).toHaveBeenCalled();
  });
});
