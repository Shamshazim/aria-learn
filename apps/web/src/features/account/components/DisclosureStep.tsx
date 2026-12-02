import { useState } from 'react';

import type { CloudDisclosure } from '@/features/account/api/account.api';

/**
 * X-02, `master-plan.md` §12.1: before a child exists, what is sent to which cloud service, and
 * why, in plain words — and an explicit yes. The vendors are this deployment's real ones, sent
 * by the API; nothing here is a list someone has to keep up to date.
 */
export function DisclosureStep(
  props: Readonly<{ disclosure: CloudDisclosure; busy: boolean; onAccept(): void }>,
): React.JSX.Element {
  const [read, setRead] = useState(false);
  const { disclosure } = props;
  const forChild = disclosure.vendors.filter((vendor) => vendor.about === 'child');
  const forParent = disclosure.vendors.filter((vendor) => vendor.about === 'parent');
  return (
    <section aria-labelledby="disclosure-title" className="account-card disclosure">
      <h2 id="disclosure-title">Before you add a child: what Aria shares</h2>
      <p>
        Aria runs on cloud services. Here is each one, what it does, and what it receives. We never
        sell data and never show ads.
      </p>
      <VendorList title="Services that help teach your child" vendors={forChild} />
      <details className="disclosure__data">
        <summary>Exactly what the AI services receive about your child</summary>
        <dl>
          {disclosure.childData.map((entry) => (
            <div key={entry.key}>
              <dt>{entry.label}</dt>
              <dd>{entry.description}</dd>
            </div>
          ))}
        </dl>
      </details>
      {forParent.length > 0 ? (
        <VendorList title="Services that only see your details" vendors={forParent} />
      ) : null}
      <label className="disclosure__agree">
        <input
          checked={read}
          onChange={(event) => {
            setRead(event.target.checked);
          }}
          type="checkbox"
        />
        I have read this and agree to Aria using these services.
      </label>
      <button
        className="parent-children__action"
        disabled={!read || props.busy}
        onClick={props.onAccept}
        type="button"
      >
        Continue
      </button>
      <p className="disclosure__version">Version {disclosure.version}</p>
    </section>
  );
}

function VendorList(
  props: Readonly<{ title: string; vendors: CloudDisclosure['vendors'] }>,
): React.JSX.Element {
  return (
    <>
      <h3>{props.title}</h3>
      <ul className="disclosure__vendors">
        {props.vendors.map((vendor) => (
          <li key={vendor.name}>
            <strong>{vendor.name}</strong> — {vendor.role} <span>{vendor.receives}</span>
          </li>
        ))}
      </ul>
    </>
  );
}
