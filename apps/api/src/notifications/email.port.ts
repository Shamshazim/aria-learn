/**
 * Email to a grown-up. Never to a child, and never about a child's learning beyond what the
 * parent can already see: these are account notices.
 */
export type EmailMessage = Readonly<{ to: string; subject: string; text: string }>;

export type EmailSender = Readonly<{
  /** Resolves once the provider accepted it; rejects with `EmailSendError` if not. */
  send(message: EmailMessage): Promise<void>;
}>;

/** The provider refused or could not be reached. The message is not repeated in the error. */
export class EmailSendError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'EmailSendError';
  }
}
