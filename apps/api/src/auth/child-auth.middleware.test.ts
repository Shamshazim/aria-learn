import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';

import { sequentialUuids } from '@/lib/ids';
import { sequentialTokens } from '@/lib/tokens';

import { fakeChildSessions } from './__fixtures__/identity.fixture';
import { requireChildSession } from './child-auth.middleware';
import { CHILD_SESSION_COOKIE, DEVICE_NONCE_HEADER } from './child-session.cookie';
import { createChildSessionService } from './child-session.service';

import type { NextFunction, Request, Response } from 'express';

/** X-05: the gate on every student route refuses a bound cookie from another device. */
const NOW = new Date('2026-12-01T09:00:00.000Z');
const TABLET = 'tablet-nonce-aaaaaaaaaaaaaaaaaaaaaaaaaaaa';

async function build() {
  const service = createChildSessionService({
    sessions: fakeChildSessions(),
    clock: { now: () => NOW },
    ids: sequentialUuids(),
    tokens: sequentialTokens(),
  });
  const { token } = await service.issue({
    studentId: 'student-1',
    parentId: 'parent-1',
    deviceLabel: null,
    deviceNonce: TABLET,
  });
  const app = express();
  // The real app reads a signed cookie; this stand-in puts the value where the parser would.
  app.use((req: Request, _response: Response, next: NextFunction) => {
    const raw = req.headers.cookie?.split('=')[1];
    Object.assign(req, { signedCookies: raw === undefined ? {} : { [CHILD_SESSION_COOKIE]: raw } });
    next();
  });
  const expiry = { endFor: () => Promise.resolve(), sweep: () => Promise.resolve(0) };
  app.use(requireChildSession({ sessions: service, expiry }));
  app.get('/student', (req: Request, response: Response) => {
    response.json({ studentId: req.studentId });
  });
  app.use((error: Error, _req: Request, response: Response, _next: NextFunction) => {
    response.status(401).json({ message: error.message });
  });
  return { app, cookie: `${CHILD_SESSION_COOKIE}=${token}` };
}

describe('the child gate and the device nonce', () => {
  it('lets the issuing device through', async () => {
    const { app, cookie } = await build();
    const response = await request(app)
      .get('/student')
      .set('Cookie', cookie)
      .set(DEVICE_NONCE_HEADER, TABLET)
      .expect(200);

    expect(response.body).toEqual({ studentId: 'student-1' });
  });

  it('refuses the same cookie from another device, and keeps refusing it', async () => {
    const { app, cookie } = await build();

    const elsewhere = await request(app).get('/student').set('Cookie', cookie).expect(401);
    expect(elsewhere.body).toEqual({
      message: 'child session presented without its device nonce',
    });
    await request(app)
      .get('/student')
      .set('Cookie', cookie)
      .set(DEVICE_NONCE_HEADER, TABLET)
      .expect(401);
  });
});
