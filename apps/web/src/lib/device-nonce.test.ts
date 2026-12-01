import { describe, expect, it } from 'vitest';

import { DEVICE_NONCE_HEADER, deviceNonce, deviceNonceHeader } from '@/lib/device-nonce';

/** A storage that remembers, unless told to forget or to throw. */
function memory(mode: 'keeps' | 'forgets' | 'throws' = 'keeps') {
  const values = new Map<string, string>();
  return {
    values,
    getItem: (key: string) => {
      if (mode === 'throws') throw new Error('SecurityError');
      return values.get(key) ?? null;
    },
    setItem: (key: string, value: string) => {
      if (mode === 'throws') throw new Error('QuotaExceededError');
      if (mode === 'keeps') values.set(key, value);
    },
  };
}

const counting = () => {
  let next = 0;
  return (bytes: Uint8Array<ArrayBuffer>) => bytes.map(() => next++ % 256);
};

describe('the device nonce (X-05)', () => {
  it('is made once and then kept, in the shape the API accepts', () => {
    const storage = memory();
    const random = counting();
    const first = deviceNonce(storage, random);

    expect(first).toMatch(/^[A-Za-z0-9_-]{22,128}$/u);
    expect(deviceNonce(storage, random)).toBe(first);
  });

  it('replaces a stored value that is not a nonce', () => {
    const storage = memory();
    storage.values.set('aria.device-nonce', 'not a nonce!');

    expect(deviceNonce(storage, counting())).toMatch(/^[A-Za-z0-9_-]{43}$/u);
  });

  it('is absent, never a new one each time, where storage cannot keep it', () => {
    expect(deviceNonce(memory('throws'), counting())).toBeNull();
    expect(deviceNonce(memory('forgets'), counting())).toBeNull();
    expect(deviceNonce(null, counting())).toBeNull();
  });

  it('becomes a header, or no header at all', () => {
    expect(deviceNonceHeader('abc')).toEqual({ [DEVICE_NONCE_HEADER]: 'abc' });
    expect(deviceNonceHeader(null)).toEqual({});
  });
});
