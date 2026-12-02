import { createTransport as createSmtpTransport } from 'nodemailer';

import type { EmailConfig } from '@/config/email';
import { EmailSendError, type EmailSender } from '@/notifications/email.port';

/**
 * Gmail, over SMTP with an app password. The only file that talks to Gmail.
 *
 * Limits worth knowing: about 500 messages a day from a personal account and about 2,000 from
 * Google Workspace. Plenty for a pilot's account notices; a busier product moves to a
 * transactional provider behind the same port.
 */
type Transport = Readonly<{
  sendMail(message: Readonly<Record<string, string>>): Promise<unknown>;
}>;

export function createGmailSender(
  config: Readonly<{ fromName: string; gmail: NonNullable<EmailConfig['gmail']> }>,
  createTransport: (options: Readonly<Record<string, unknown>>) => Transport = (options) =>
    createSmtpTransport(options),
): EmailSender {
  const transport = createTransport({
    host: 'smtp.gmail.com',
    port: 465,
    secure: true,
    auth: { user: config.gmail.user, pass: config.gmail.appPassword },
  });
  const from = `"${config.fromName.replaceAll('"', '')}" <${config.gmail.user}>`;
  return {
    send: async ({ to, subject, text }) => {
      try {
        await transport.sendMail({ from, to, subject, text });
      } catch (error) {
        // Not passed on as the cause: nodemailer's error carries the recipient in its message,
        // its `rejected` list and Gmail's response, and the logger prints a cause in full.
        throw new EmailSendError(`gmail refused the message (${smtpCodes(error)})`);
      }
    },
  };
}

/** What went wrong, without who it was for: nodemailer's code and Gmail's SMTP status number. */
function smtpCodes(error: unknown): string {
  if (typeof error !== 'object' || error === null) return 'unknown';
  const code: unknown = Reflect.get(error, 'code');
  const status: unknown = Reflect.get(error, 'responseCode');
  const parts = [
    typeof code === 'string' && /^[A-Z_]{1,32}$/u.test(code) ? code : null,
    typeof status === 'number' && Number.isInteger(status) ? String(status) : null,
  ].filter((part) => part !== null);
  return parts.length === 0 ? 'unknown' : parts.join(' ');
}
