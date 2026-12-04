import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useConsentReturn } from '@/features/account/hooks/useConsentReturn';

describe('coming back from the card check (P0-28)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('asks again until the consent has landed, then stops', async () => {
    let consented = false;
    const refresh = vi.fn(() => Promise.resolve());
    const { result, rerender } = renderHook(() =>
      useConsentReturn({ returned: true, consented, refresh }),
    );
    expect(result.current).toBe(true);

    await act(() => vi.advanceTimersByTimeAsync(2_000));
    await act(() => vi.advanceTimersByTimeAsync(2_000));
    expect(refresh).toHaveBeenCalledTimes(2);

    consented = true;
    rerender();
    await act(() => vi.advanceTimersByTimeAsync(10_000));
    expect(result.current).toBe(false);
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it('gives up after ten tries, rather than polling forever', async () => {
    const refresh = vi.fn(() => Promise.resolve());
    const { result } = renderHook(() =>
      useConsentReturn({ returned: true, consented: false, refresh }),
    );

    for (let i = 0; i < 12; i += 1) await act(() => vi.advanceTimersByTimeAsync(2_000));

    expect(refresh).toHaveBeenCalledTimes(10);
    expect(result.current).toBe(false);
  });

  it('does nothing for a parent who did not come back from the check', async () => {
    const refresh = vi.fn(() => Promise.resolve());
    renderHook(() => useConsentReturn({ returned: false, consented: false, refresh }));

    await act(() => vi.advanceTimersByTimeAsync(10_000));
    expect(refresh).not.toHaveBeenCalled();
  });
});
