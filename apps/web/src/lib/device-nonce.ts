/**
 * X-05: this device's own nonce, sent with every API request.
 *
 * A child session is bound to the nonce of the device it was issued on, and a request that
 * carries the session cookie without that nonce ends the session. The nonce lives in local
 * storage, which no cookie reaches: copying the cookie alone is not enough to use it, and a
 * script that can read the nonce still cannot read the http-only cookie.
 *
 * Where storage is unavailable (a private window, blocked site data) there is no nonce, and a
 * session issued then is simply not bound — never a fresh nonce per page load, which would end
 * the child's session on every reload.
 */
export const DEVICE_NONCE_HEADER = 'x-aria-device-nonce';

const STORAGE_KEY = 'aria.device-nonce';
const NONCE_PATTERN = /^[A-Za-z0-9_-]{22,128}$/u;

type NonceStorage = Pick<Storage, 'getItem' | 'setItem'>;

export function deviceNonce(
  storage: NonceStorage | null = browserStorage(),
  random: (bytes: Uint8Array<ArrayBuffer>) => Uint8Array<ArrayBuffer> = (bytes) =>
    crypto.getRandomValues(bytes),
): string | null {
  if (storage === null) return null;
  try {
    const stored = storage.getItem(STORAGE_KEY);
    if (stored !== null && NONCE_PATTERN.test(stored)) return stored;
    const fresh = base64Url(random(new Uint8Array(32)));
    storage.setItem(STORAGE_KEY, fresh);
    // Read back: a storage that accepts the write and forgets it would otherwise hand out a
    // different nonce on the next request.
    return storage.getItem(STORAGE_KEY) === fresh ? fresh : null;
  } catch {
    return null;
  }
}

/** The header to spread into a request, or nothing when this device has no nonce. */
export function deviceNonceHeader(nonce: string | null = deviceNonce()): Record<string, string> {
  return nonce === null ? {} : { [DEVICE_NONCE_HEADER]: nonce };
}

function browserStorage(): NonceStorage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

function base64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/u, '');
}
