import { z } from 'zod';

/**
 * The email slice of configuration: parent emails sent through Gmail's SMTP server with an app
 * password (Google Account → Security → App passwords, 2-step verification on). The password
 * lives in `.env` and the deployment's secrets, never in the repository.
 */
export const emailEnvSchema = z.object({
  GMAIL_USER: z.email().optional(),
  /** Google shows it as four groups of four; the spaces are not part of it. */
  GMAIL_APP_PASSWORD: z
    .string()
    .transform((value) => value.replaceAll(' ', ''))
    .pipe(z.string().regex(/^[a-z]{16}$/u, 'must be the 16-letter Google app password'))
    .optional(),
  EMAIL_FROM_NAME: z.string().trim().min(1).max(60).default('Aria Learn'),
});

export type EmailEnv = z.infer<typeof emailEnvSchema>;

export type EmailConfig = Readonly<{
  fromName: string;
  /** Absent where Gmail is not configured: emails are logged as not sent, never pretended. */
  gmail: Readonly<{ user: string; appPassword: string }> | undefined;
}>;

export function emailIssues(env: EmailEnv): readonly Readonly<{ path: string; message: string }>[] {
  const user = env.GMAIL_USER !== undefined;
  const password = env.GMAIL_APP_PASSWORD !== undefined;
  return user === password
    ? []
    : [{ path: 'GMAIL_USER', message: 'and GMAIL_APP_PASSWORD must be supplied together' }];
}

export function toEmailConfig(env: EmailEnv): EmailConfig {
  return {
    fromName: env.EMAIL_FROM_NAME,
    gmail:
      env.GMAIL_USER === undefined || env.GMAIL_APP_PASSWORD === undefined
        ? undefined
        : { user: env.GMAIL_USER, appPassword: env.GMAIL_APP_PASSWORD },
  };
}
