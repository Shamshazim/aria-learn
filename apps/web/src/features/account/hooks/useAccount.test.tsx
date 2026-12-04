import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { accountApi, DISCLOSURE } from '@/features/account/__fixtures__/account.fixture';
import { useAccount } from '@/features/account/hooks/useAccount';

describe('the family account (X-02)', () => {
  it('loads the disclosure and the plan once the parent is signed in', async () => {
    const { result } = renderHook(() => useAccount(accountApi(), 'parent-token'));

    await waitFor(() => {
      expect(result.current.disclosure?.version).toBe(DISCLOSURE.version);
    });
    expect(result.current.billing?.plan).toBe('trial');
  });

  it('accepts the version it was shown, then reloads', async () => {
    let accepted = false;
    const acceptDisclosure = vi.fn(() => {
      accepted = true;
      return Promise.resolve();
    });
    const api = accountApi({
      acceptDisclosure,
      disclosure: () => Promise.resolve({ ...DISCLOSURE, accepted }),
    });
    const { result } = renderHook(() => useAccount(api, 'parent-token'));
    await waitFor(() => {
      expect(result.current.disclosure).not.toBeNull();
    });

    await act(() => result.current.accept());

    expect(acceptDisclosure).toHaveBeenCalledWith('parent-token', DISCLOSURE.version);
    expect(result.current.disclosure?.accepted).toBe(true);
  });

  it('sends the parent to Stripe for a plan, and to the portal to manage it', async () => {
    const go = vi.fn();
    const { result } = renderHook(() => useAccount(accountApi(), 'parent-token', go));

    await act(() => result.current.choosePlan('yearly'));
    await act(() => result.current.manage());

    expect(go.mock.calls).toEqual([
      ['https://checkout.stripe.test/c/1'],
      ['https://billing.stripe.test/p/1'],
    ]);
  });

  it('says plainly when Stripe could not be reached, and goes nowhere', async () => {
    const go = vi.fn();
    const api = accountApi({ checkout: () => Promise.reject(new Error('503')) });
    const { result } = renderHook(() => useAccount(api, 'parent-token', go));

    await act(() => result.current.choosePlan('monthly'));

    expect(result.current.failed).toBe(true);
    expect(go).not.toHaveBeenCalled();
  });

  it('asks for nothing without a parent token', () => {
    const disclosure = vi.fn(() => Promise.resolve(DISCLOSURE));
    renderHook(() => useAccount(accountApi({ disclosure }), null));

    expect(disclosure).not.toHaveBeenCalled();
  });

  it('sends the parent to Stripe for the consent card check (P0-28)', async () => {
    const go = vi.fn();
    const { result } = renderHook(() => useAccount(accountApi(), 'parent-token', go));
    await waitFor(() => {
      expect(result.current.consented).toBe(false);
    });

    await act(() => result.current.startConsent());

    expect(go).toHaveBeenCalledWith('https://checkout.stripe.test/consent');
  });
});
