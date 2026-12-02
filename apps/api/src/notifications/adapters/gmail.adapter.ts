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
        // Gmail's error can echo the recipient back; the log gets the cause, not the address.
        throw new EmailSendError('gmail refused the message', { cause: error });
      }
    },
  };
}
