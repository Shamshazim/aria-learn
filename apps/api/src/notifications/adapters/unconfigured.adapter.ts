import type { Logger } from '@/lib/logger';
import type { EmailSender } from '@/notifications/email.port';

/**
 * Where no email is configured. It says so in the log, every time, with the subject and not the
 * address — never a silent success that leaves a parent believing they were told.
 */
export function createUnconfiguredSender(logger: Pick<Logger, 'warn'>): EmailSender {
  return {
    send: ({ subject }) => {
      logger.warn({ event: 'email_not_configured', subject }, 'Email is not configured; not sent');
      return Promise.resolve();
    },
  };
}
