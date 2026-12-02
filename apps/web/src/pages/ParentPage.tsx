import { Link, useSearchParams } from 'react-router-dom';

import { accountApi, identityApi } from '@/app/services';
import {
  ConsentStep,
  DisclosureStep,
  PlanSummary,
  useAccount,
  useConsentReturn,
} from '@/features/account';
import { AddChildForm, ChildSettingsRow, useAuth, useParentChildren } from '@/features/auth';
import '@/features/auth/styles/auth.css';
import '@/features/account/styles/account.css';

/**
 * The grown-up's screen (P2H-12): the children on this account, and how each one signs in.
 *
 * Deliberately small. A parent dashboard is P6-01; this is the part without which a family
 * cannot use the product at all.
 */
export default function ParentPage(): React.JSX.Element {
  const { state } = useAuth();
  const token = state.parent?.accessToken ?? null;
  const children = useParentChildren(identityApi, token);
  const account = useAccount(accountApi, token);

  return (
    <main className="auth-page">
      <h1 className="auth-page__title">Grown-ups</h1>
      {children.failed ? (
        <p className="auth-page__problem" role="alert">
          That did not save. Please try again.
        </p>
      ) : null}
      <ul className="parent-children">
        {children.children.map((child) => (
          <ChildSettingsRow
            key={child.id}
            busy={children.busy}
            child={child}
            onChange={(input) => {
              void children.update(child.id, input);
            }}
            onConsent={() => {
              void children.allowVoice(child.id);
            }}
          />
        ))}
      </ul>
      <ChildrenAccount account={account} family={children} />
      <footer className="auth-page__footer">
        <Link to="/who">Back to the picker</Link>
        <Link to="/parent/billing">Plan and billing</Link>
      </footer>
    </main>
  );
}

/**
 * X-02: the disclosure comes before any child, then the plan. Where the disclosure cannot be
 * loaded the form still shows — the API refuses a child without it, so the rule never rests on
 * this screen.
 */
function ChildrenAccount(
  props: Readonly<{
    account: ReturnType<typeof useAccount>;
    family: ReturnType<typeof useParentChildren>;
  }>,
): React.JSX.Element {
  const { account, family } = props;
  const [params] = useSearchParams();
  const checking = useConsentReturn({
    returned: params.get('consent') === 'done',
    consented: account.consented,
    refresh: account.refresh,
  });
  return (
    <>
      <FirstStep account={account} checking={checking} family={family} />
      {account.billing === null ? null : (
        <PlanSummary
          billing={account.billing}
          busy={account.busy}
          onManage={() => {
            void account.manage();
          }}
        />
      )}
    </>
  );
}

/**
 * What stands between this parent and adding a child, in order: the cloud disclosure, then
 * verified consent (P0-28), then the form itself. Where a step cannot be loaded the form shows
 * — the API refuses a child without both, so the rule never rests on this screen.
 */
function FirstStep(
  props: Readonly<{
    account: ReturnType<typeof useAccount>;
    family: ReturnType<typeof useParentChildren>;
    checking: boolean;
  }>,
): React.JSX.Element {
  const { account, family } = props;
  const disclosure = account.disclosure;
  if (disclosure !== null && !disclosure.accepted) {
    return (
      <DisclosureStep
        busy={account.busy}
        disclosure={disclosure}
        onAccept={() => {
          void account.accept();
        }}
      />
    );
  }
  if (account.consented === false) {
    return (
      <ConsentStep
        busy={account.busy}
        checking={props.checking}
        onConfirm={() => {
          void account.startConsent();
        }}
      />
    );
  }
  return (
    <AddChildForm
      busy={family.busy}
      onSubmit={(input) => {
        void family.add(input);
      }}
    />
  );
}
