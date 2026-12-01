import { PROTOCOL_VERSION, type Band, type Grade } from '@aria/shared';

import type { Page } from '@playwright/test';

/**
 * A fixed arrival: a welcome, the difficulty check-in and a recommendation, for one child.
 *
 * X-03-F1: the class picker's visual baseline used to be captured against whatever API was
 * running on the developer's machine, so its picture was of that database. It answers from
 * here now, the same answer every time.
 */
export async function routeArrival(
  page: Page,
  profile: Readonly<{ band: Band; grade: Grade }>,
): Promise<void> {
  await page.route('**/api/v1/student/arrival', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(arrivalResponse(profile)),
    }),
  );
}

export function arrivalResponse(profile: Readonly<{ band: Band; grade: Grade }>): unknown {
  const base = {
    at: '2026-08-24T20:00:00.000Z',
    protocolVersion: PROTOCOL_VERSION,
    speech: null,
    display: [],
    expects: 'none',
  };
  return {
    data: {
      arrivalId: '00000000-0000-4000-8000-000000000001',
      recommendedSubject: 'math',
      student: profile,
      classes: [
        { subjectId: 'mathematics', name: 'Mathematics', grade: profile.grade },
        { subjectId: 'writing', name: 'Writing', grade: profile.grade },
      ],
      moves: [
        {
          ...base,
          id: 'welcome-1',
          kind: 'WELCOME',
          speech: { text: 'Welcome back, Sam.' },
          basedOn: ['fact-1'],
        },
        {
          ...base,
          id: 'check-1',
          kind: 'CHECK_IN',
          speech: { text: 'Easy start or a challenge?' },
          about: 'difficulty',
          expects: 'choice',
        },
        {
          ...base,
          id: 'recommend-1',
          kind: 'RECOMMEND',
          speech: { text: 'Math is ready.' },
          subjectId: 'math',
          grade: profile.grade,
          reason: 'Practice is due.',
          expects: 'choice',
        },
      ],
    },
  };
}
