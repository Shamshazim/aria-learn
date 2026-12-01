import { describe, expect, it } from 'vitest';

import { sequentialUuids } from '@/lib/ids';
import { sequentialTokens } from '@/lib/tokens';

import { fakeChildSessions } from './__fixtures__/identity.fixture';
import { createChildSessionService } from './child-session.service';

/**
 * X-05: "Session cookie stolen and used from another device: device nonce mismatch → session
 * invalidated, child re-picks their picture (P2H-12), parent not alarmed."
 */
const NOW = new Date('2026-12-01T09:00:00.000Z');
const TABLET = 'tablet-nonce-aaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const OTHER = 'other-nonce-bbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';

function build() {
  const sessions = fakeChildSessions();
  const service = createChildSessionService({
    sessions,
    clock: { now: () => NOW },
    ids: sequentialUuids(),
    tokens: sequentialTokens(),
  });
  return { service, sessions };
}

function issue(service: ReturnType<typeof build>['service'], deviceNonce: string | null) {
  return service.issue({
    studentId: 'student-1',
    parentId: 'parent-1',
    deviceLabel: 'kitchen tablet',
    deviceNonce,
  });
}

describe('a child session bound to its device', () => {
  it('stores only the hash of the nonce', async () => {
    const { service, sessions } = build();
    await issue(service, TABLET);

    const stored = [...sessions.rows.values()][0]?.deviceNonceHash;
    expect(stored).toMatch(/^[0-9a-f]{64}$/u);
    expect(stored).not.toBe(TABLET);
  });

  it('is accepted from the device it was issued on', async () => {
    const { service } = build();
    const { token } = await issue(service, TABLET);

    await expect(service.check(token, TABLET)).resolves.toMatchObject({ status: 'active' });
  });

  it.each([
    ['another device', OTHER],
    ['no nonce at all', null],
  ])('is ended, not just refused, when the cookie arrives from %s', async (_label, nonce) => {
    const { service } = build();
    const { token } = await issue(service, TABLET);

    await expect(service.check(token, nonce)).resolves.toMatchObject({ status: 'other_device' });
    // Ended: the right device cannot use it any more either, so the copy is worthless.
    await expect(service.check(token, TABLET)).resolves.toEqual({ status: 'unknown' });
  });

  it('cannot be refreshed from another device, and stays bound through a refresh', async () => {
    const { service } = build();
    const { token } = await issue(service, TABLET);

    const refreshed = await service.rotate(token, TABLET);
    if (refreshed === null) throw new Error('the refresh was refused');
    await expect(service.check(refreshed.token, OTHER)).resolves.toMatchObject({
      status: 'other_device',
    });

    const { token: second } = await issue(service, TABLET);
    await expect(service.rotate(second, OTHER)).resolves.toBeNull();
  });

  it('leaves a session issued without a nonce unbound, until it expires', async () => {
    const { service } = build();
    const { token } = await issue(service, null);

    await expect(service.check(token, OTHER)).resolves.toMatchObject({ status: 'active' });
    await expect(service.check(token)).resolves.toMatchObject({ status: 'active' });
  });
});
