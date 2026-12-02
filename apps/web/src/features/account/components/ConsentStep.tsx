/**
 * P0-28: verifiable parental consent, by a card check through Stripe. Said plainly: why it is
 * asked, what it costs (nothing — it is refunded), and that the card goes to Stripe, not to us.
 */
export function ConsentStep(
  props: Readonly<{ busy: boolean; checking: boolean; onConfirm(): void }>,
): React.JSX.Element {
  return (
    <section aria-labelledby="consent-title" className="account-card">
      <h2 id="consent-title">Confirm you’re the grown-up</h2>
      <p>
        US law (COPPA) asks us to check that a parent is an adult before a child can use Aria. We do
        it with a 50¢ card payment through Stripe, refunded straight away. Your card details go to
        Stripe, never to us.
      </p>
      {props.checking ? (
        <p role="status">Checking your card with Stripe — this takes a moment.</p>
      ) : (
        <button
          className="parent-children__action"
          disabled={props.busy}
          onClick={props.onConfirm}
          type="button"
        >
          Confirm with a card
        </button>
      )}
    </section>
  );
}
