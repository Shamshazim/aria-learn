/**
 * The identity seam (P2H-12): who is asking, and what they are allowed to be.
 *
 * Everything else in this folder is internal. A caller composes a middleware or a service from
 * here; nothing outside reaches for a verifier, a cookie helper or a hasher directly, and
 * nothing is exported that nothing outside uses.
 */
export { requireParentAuth, requireParent } from './parent-auth.middleware';
export { requireChildSession } from './child-auth.middleware';
export { createParentIdentityService } from './parent-identity.service';
export type { ParentIdentityService } from './parent-identity.service';
export { createSupabaseTokenVerifier } from './supabase-jwt.verifier';
export type { ParentTokenVerifier, VerifiedParentToken } from './supabase-jwt.verifier';
export { createChildSessionService, CHILD_SESSION_IDLE_MS } from './child-session.service';
export type { ChildSessionService } from './child-session.service';
export { createChildCredentialService, MAX_ATTEMPTS } from './pin.service';
export type { ChildCredentialService, ChildLoginAttempt } from './pin.service';
export { argon2Hasher } from './secret-hasher';
export type { SecretHasher } from './secret-hasher';
export {
  clearChildCookie,
  DEVICE_NONCE_HEADER,
  readChildCookie,
  readDeviceNonce,
  setChildCookie,
} from './child-session.cookie';

/* P0-28: a parent's session as a revocable row, and a device trusted without one. */
export { createParentSessionService } from './parent-session.service';
export type { ParentSessionService } from './parent-session.service';
export { requireDeviceGrant, requireGrant, DEVICE_HEADER } from './device-auth.middleware';
export { createSupabaseDirectory, createRecordingDirectory } from './provider-directory';
export type { ProviderDirectory } from './provider-directory';
