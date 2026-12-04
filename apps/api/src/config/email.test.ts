import { describe, expect, it } from 'vitest';

import { loadConfig } from '@/config';

const BASE = { NODE_ENV: 'test', DATABASE_URL: 'postgresql://aria:aria@localhost:5432/aria_test' };

describe('email configuration', () => {
  it('takes the app password as Google shows it, in groups with spaces', () => {
    const config = loadConfig(
      { ...BASE, GMAIL_USER: 'aria.family@gmail.com', GMAIL_APP_PASSWORD: 'abcd efgh ijkl mnop' },
      'test',
    );

    expect(config.email).toEqual({
      fromName: 'Aria Learn',
      gmail: { user: 'aria.family@gmail.com', appPassword: 'abcdefghijklmnop' },
    });
  });

  it('is unconfigured, not broken, with neither set', () => {
    expect(loadConfig(BASE, 'test').email.gmail).toBeUndefined();
  });

  it('refuses one without the other, and a password that is not an app password', () => {
    expect(() => loadConfig({ ...BASE, GMAIL_USER: 'aria.family@gmail.com' }, 'test')).toThrow(
      /GMAIL_USER/u,
    );
    expect(() =>
      loadConfig(
        { ...BASE, GMAIL_USER: 'aria.family@gmail.com', GMAIL_APP_PASSWORD: 'my-real-password' },
        'test',
      ),
    ).toThrow(/app password/u);
  });
});
