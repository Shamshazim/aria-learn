import type { Page } from '@playwright/test';

/**
 * X-03: devices that cannot do voice, described to a real browser before the page loads.
 *
 * Each one is the smallest change that makes a capable test browser look like the device in
 * `dev-docs/qa/device-matrix.md`: the API is taken away, or answers the way that device's
 * browser does. Nothing else about the page is touched.
 */

/** An old or locked-down browser with no WebRTC: no peer connection to make a call with. */
export async function withoutWebRtc(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const scope = window as unknown as Record<string, unknown>;
    delete scope.RTCPeerConnection;
    delete scope.webkitRTCPeerConnection;
  });
}

/**
 * A microphone the browser has already refused for this site: a managed Chromebook's policy,
 * or a "Don't allow" tapped once and remembered. The permission query says `denied`.
 */
export async function withMicrophoneDenied(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const permissions = navigator.permissions as Permissions | undefined;
    if (permissions === undefined) return;
    const query = permissions.query.bind(permissions);
    permissions.query = (descriptor: PermissionDescriptor) =>
      descriptor.name === ('microphone' as PermissionName)
        ? Promise.resolve({ state: 'denied' } as PermissionStatus)
        : query(descriptor);
  });
}

/** Counts calls to the voice negotiation, which a device that cannot do voice must not make. */
export function countRealtimeRequests(page: Page): () => number {
  let count = 0;
  page.on('request', (request) => {
    if (/\/api\/v1\/student\/session\/[^/]+\/realtime$/u.test(new URL(request.url()).pathname))
      count += 1;
  });
  return () => count;
}
