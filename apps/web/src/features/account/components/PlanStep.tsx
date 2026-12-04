import type { PaidPlan } from '@/features/account/api/account.api';
import { PLAN_FACTS, PLANS } from '@/features/account/copy/account.copy';

/** X-02: the two plans. Choosing one goes to Stripe's own checkout page. */
export function PlanStep(
  props: Readonly<{ busy: boolean; onChoose(plan: PaidPlan): void }>,
): React.JSX.Element {
  return (
    <section aria-labelledby="plan-title" className="account-card">
      <h2 id="plan-title">Choose a plan</h2>
      <p>{PLAN_FACTS}</p>
      <ul className="plans">
        {(['monthly', 'yearly'] as const).map((plan) => (
          <li key={plan} className="plans__plan">
            <h3>{PLANS[plan].title}</h3>
            <p className="plans__price">{PLANS[plan].price}</p>
            <p>{PLANS[plan].note}</p>
            <button
              className="parent-children__action"
              disabled={props.busy}
              onClick={() => {
                props.onChoose(plan);
              }}
              type="button"
            >
              Choose {PLANS[plan].title.toLowerCase()}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
