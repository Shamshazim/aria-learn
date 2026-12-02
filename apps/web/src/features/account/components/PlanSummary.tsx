import type { BillingStatus } from '@/features/account/api/account.api';
import { statusLine } from '@/features/account/copy/account.copy';

/**
 * X-02: where the family stands, in one sentence, and the one thing to do about it. A paying
 * family manages their plan on Stripe's page; everyone else is offered the plans.
 */
export function PlanSummary(
  props: Readonly<{
    billing: BillingStatus;
    busy: boolean;
    now?: Date;
    onManage(): void;
  }>,
): React.JSX.Element {
  const { billing } = props;
  const paying = billing.plan !== 'trial' && billing.status !== 'expired';
  return (
    <section aria-labelledby="plan-summary-title" className="account-card">
      <h2 id="plan-summary-title">Your plan</h2>
      <p role="status">{statusLine(billing, props.now ?? new Date())}</p>
      {paying ? (
        <button
          className="parent-children__action"
          disabled={props.busy}
          onClick={props.onManage}
          type="button"
        >
          Manage card, plan or cancellation
        </button>
      ) : null}
    </section>
  );
}
