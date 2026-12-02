import type { Subscription } from '@/billing/billing.types';
import type { Logger } from '@/lib/logger';
import type { EmailSender } from '@/notifications/email.port';
import type { ParentRepository } from '@/repositories/parent.repository';

/**
 * X-02: "Payment fails: `past_due` with a 7-day grace; the child's sessions continue through
 * grace; the parent is emailed once, not daily."
 *
 * Plain, and about the account only: what happened, that lessons carry on until a date, where
 * to fix it, and that nothing is deleted. No child's name, no learning detail, no amount owed.
 */
const DAY_MS = 24 * 60 * 60 * 1_000;

export function paymentFailedEmail(
  input: Readonly<{ graceUntil: Date; billingUrl: string }>,
): Readonly<{ subject: string; text: string }> {
  const until = input.graceUntil.toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC',
  });
  return {
    subject: 'Your Aria payment didn’t go through',
    text: [
      'Hello,',
      '',
      // Not "this month's": a yearly plan fails once a year.
      'We couldn’t take the latest payment for your Aria plan.',
      '',
      `Lessons keep working until ${until}. To keep them going after that, please update your card here:`,
      input.billingUrl,
      '',
      'Nothing has been deleted, and nothing will be because of this.',
      '',
      'This is the only email we will send about it.',
      '',
      'Aria Learn',
    ].join('\n'),
  };
}

export function createPaymentFailedNotifier(deps: {
  email: EmailSender;
  parents: Pick<ParentRepository, 'findById'>;
  graceDays: number;
  billingUrl: string;
  logger: Pick<Logger, 'info' | 'warn' | 'error'>;
}): (subscription: Subscription) => Promise<void> {
  return async (subscription) => {
    try {
      const parent = await deps.parents.findById(subscription.parentId);
      if (parent?.email == null) {
        deps.logger.warn({ event: 'payment_failed_email_skipped' }, 'No address to tell');
        return;
      }
      const since = subscription.pastDueSince ?? new Date();
      const graceUntil = new Date(since.getTime() + deps.graceDays * DAY_MS);
      await deps.email.send({
        to: parent.email,
        ...paymentFailedEmail({ graceUntil, billingUrl: deps.billingUrl }),
      });
      deps.logger.info({ event: 'payment_failed_email_sent' }, 'Told the parent once');
    } catch (error) {
      deps.logger.error(
        { err: error, event: 'payment_failed_email_failed' },
        'Could not tell the parent',
      );
    }
  };
}
