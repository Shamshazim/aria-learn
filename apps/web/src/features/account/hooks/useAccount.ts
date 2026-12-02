import { useCallback, useEffect, useState } from 'react';

import type {
  AccountApi,
  BillingStatus,
  CloudDisclosure,
  PaidPlan,
} from '@/features/account/api/account.api';

/**
 * The family's account for the parent screens (X-02): the cloud disclosure and the plan.
 *
 * `go` is how a parent is sent to Stripe's own pages. Injected so a test can see where it would
 * have gone; the browser's default is a full navigation, because Stripe's pages are not ours to
 * frame.
 */
export type AccountView = Readonly<{
  disclosure: CloudDisclosure | null;
  billing: BillingStatus | null;
  /** P0-28: live verified consent on file; `null` until known. */
  consented: boolean | null;
  busy: boolean;
  failed: boolean;
  accept(): Promise<void>;
  choosePlan(plan: PaidPlan): Promise<void>;
  manage(): Promise<void>;
  startConsent(): Promise<void>;
  /** Ask again — after returning from Stripe, before its webhook has landed. */
  refresh(): Promise<void>;
}>;

export function useAccount(
  api: AccountApi,
  token: string | null,
  go: (url: string) => void = (url) => {
    window.location.assign(url);
  },
): AccountView {
  const data = useAccountData(api, token);
  const action = useAction(token, data.setFailed);
  return {
    disclosure: data.disclosure,
    billing: data.billing,
    consented: data.consented,
    busy: action.busy,
    failed: data.failed,
    accept: () =>
      action.run(async (parentToken) => {
        if (data.disclosure === null) return;
        await api.acceptDisclosure(parentToken, data.disclosure.version);
        await data.reload();
      }),
    choosePlan: (plan) =>
      action.run(async (parentToken) => {
        go(await api.checkout(parentToken, plan));
      }),
    manage: () =>
      action.run(async (parentToken) => {
        go(await api.portal(parentToken));
      }),
    refresh: () => data.reload().catch(() => undefined),
    startConsent: () =>
      action.run(async (parentToken) => {
        go(await api.startConsentCheck(parentToken));
      }),
  };
}

/** The disclosure and the plan, loaded together when the parent's token is known. */
function useAccountData(api: AccountApi, token: string | null) {
  const [disclosure, setDisclosure] = useState<CloudDisclosure | null>(null);
  const [billing, setBilling] = useState<BillingStatus | null>(null);
  const [consented, setConsented] = useState<boolean | null>(null);
  const [failed, setFailed] = useState(false);
  const reload = useCallback(async () => {
    if (token === null) return;
    const [nextDisclosure, nextBilling, nextConsented] = await Promise.all([
      api.disclosure(token),
      api.billing(token),
      api.consented(token),
    ]);
    setDisclosure(nextDisclosure);
    setBilling(nextBilling);
    setConsented(nextConsented);
  }, [api, token]);
  useEffect(() => {
    let cancelled = false;
    void reload().catch(() => {
      if (!cancelled) setFailed(true);
    });
    return () => {
      cancelled = true;
    };
  }, [reload]);
  return { disclosure, billing, consented, failed, setFailed, reload };
}

/** One shape for every parent action: busy while it runs, and a plain failure if it does not. */
function useAction(token: string | null, setFailed: (failed: boolean) => void) {
  const [busy, setBusy] = useState(false);
  const run = useCallback(
    async (perform: (parentToken: string) => Promise<void>) => {
      if (token === null) return;
      setBusy(true);
      setFailed(false);
      try {
        await perform(token);
      } catch {
        setFailed(true);
      } finally {
        setBusy(false);
      }
    },
    [setFailed, token],
  );
  return { busy, run };
}
