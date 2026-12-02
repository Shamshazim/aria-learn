import { Link, useSearchParams } from 'react-router-dom';

import { accountApi } from '@/app/services';
import { PlanStep, PlanSummary, useAccount } from '@/features/account';
import { useAuth } from '@/features/auth';
import '@/features/auth/styles/auth.css';
import '@/features/account/styles/account.css';

/**
 * The grown-up's plan (X-02). Stripe hosts the card form and the cancellation; this page says
 * where the family stands and sends them there.
 */
export default function BillingPage(): React.JSX.Element {
  const { state } = useAuth();
  const account = useAccount(accountApi, state.parent?.accessToken ?? null);
  const [params] = useSearchParams();
  const returned = params.get('checkout');
  const billing = account.billing;
  const choosing =
    billing !== null &&
    (billing.plan === 'trial' || billing.status === 'expired' || !billing.entitled);
  return (
    <main className="auth-page">
      <h1 className="auth-page__title">Your plan</h1>
      {returned === 'success' ? (
        <p role="status">Thank you. Your plan is being set up — this page updates in a moment.</p>
      ) : null}
      {returned === 'cancelled' ? <p role="status">No change was made.</p> : null}
      {account.failed ? (
        <p className="auth-page__problem" role="alert">
          That did not work. Please try again in a minute.
        </p>
      ) : null}
      {billing === null ? null : (
        <PlanSummary
          billing={billing}
          busy={account.busy}
          onManage={() => {
            void account.manage();
          }}
        />
      )}
      {choosing ? (
        <PlanStep
          busy={account.busy}
          onChoose={(plan) => {
            void account.choosePlan(plan);
          }}
        />
      ) : null}
      <footer className="auth-page__footer">
        <Link to="/parent">Back to your children</Link>
      </footer>
    </main>
  );
}
