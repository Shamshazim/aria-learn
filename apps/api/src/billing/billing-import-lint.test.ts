import { beforeAll, describe, expect, it } from 'vitest';

import { lintRuleIds, warmLint, WARM_LINT_TIMEOUT_MS } from '@/testing/eslint-probe';

/**
 * X-02: "No code path in `apps/web/src/features/session` or `packages/tutor` imports anything
 * from `billing/` (lint rule)." Asserted against the real ESLint config, on both sides of the
 * boundary.
 */
const IMPORT =
  "import type { Entitlement } from '../../billing/billing.types';\nexport type T = Entitlement;\n";

describe('the billing import boundary', () => {
  beforeAll(warmLint, WARM_LINT_TIMEOUT_MS);

  it.each([
    'apps/web/src/features/session/hooks/useTutorSession.ts',
    'packages/tutor/src/policy/allowed-set.ts',
  ])('refuses a billing import in %s', async (file) => {
    expect(await lintRuleIds(IMPORT, file)).toContain('no-restricted-imports');
  });

  it('allows billing where billing belongs', async () => {
    const source =
      "import type { Entitlement } from '@/billing/billing.types';\nexport type T = Entitlement;\n";
    expect(
      await lintRuleIds(source, 'apps/api/src/middleware/require-entitlement.ts'),
    ).not.toContain('no-restricted-imports');
  });
});
