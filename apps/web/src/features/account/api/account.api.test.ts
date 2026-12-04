import { describe, expect, it, vi } from 'vitest';

import { createApiClient } from '@/api';
import { createAccountApi } from '@/features/account/api/account.api';

function respond(data: unknown) {
  return vi
    .fn<typeof fetch>()
    .mockResolvedValue(new Response(JSON.stringify({ data }), { status: 200 }));
}

describe('the account API (X-02)', () => {
  it('sends the version it accepted, with the parent token and a single-use key', async () => {
    const fetcher = respond({ accepted: true, version: 'cd-1' });
    const api = createAccountApi(
      createApiClient({ baseUrl: '', fetcher, deviceNonce: () => null }),
    );

    await api.acceptDisclosure('parent-token', 'cd-1');

    const [url, init] = fetcher.mock.calls[0] ?? [];
    const headers = new Headers(init?.headers);
    expect(url).toBe('/api/v1/parent/disclosure/accept');
    expect(headers.get('authorization')).toBe('Bearer parent-token');
    expect(headers.get('idempotency-key')).not.toBeNull();
    expect(init?.body).toBe(JSON.stringify({ version: 'cd-1' }));
  });

  it('returns the checkout page for a plan, and nothing else from the body', async () => {
    const fetcher = respond({ url: 'https://checkout.stripe.test/c/1' });
    const api = createAccountApi(
      createApiClient({ baseUrl: '', fetcher, deviceNonce: () => null }),
    );

    await expect(api.checkout('parent-token', 'monthly')).resolves.toBe(
      'https://checkout.stripe.test/c/1',
    );
    expect(fetcher.mock.calls[0]?.[1]?.body).toBe(JSON.stringify({ plan: 'monthly' }));
  });

  it('counts only consent that has not been withdrawn (P0-28)', async () => {
    const live = createAccountApi(
      createApiClient({
        baseUrl: '',
        fetcher: respond([{ withdrawnAt: '2026-01-01T00:00:00.000Z' }, { withdrawnAt: null }]),
        deviceNonce: () => null,
      }),
    );
    const withdrawn = createAccountApi(
      createApiClient({
        baseUrl: '',
        fetcher: respond([{ withdrawnAt: '2026-01-01T00:00:00.000Z' }]),
        deviceNonce: () => null,
      }),
    );

    await expect(live.consented('parent-token')).resolves.toBe(true);
    await expect(withdrawn.consented('parent-token')).resolves.toBe(false);
  });
});
