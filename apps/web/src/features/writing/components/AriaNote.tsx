import { WRITING_COPY } from '@/features/writing/copy/writing.copy';

/**
 * P4-07: Aria's one note — one thing to change and why — and a way to try it. Shown above the
 * child's own words, so the rewrite starts from what they wrote.
 */
export function AriaNote(props: {
  note: string;
  reason: string;
  draft: string;
  acknowledgement?: string;
  onTryIt: () => void;
}): React.JSX.Element {
  return (
    <section aria-label={WRITING_COPY.noteHeading} className="aria-note">
      {props.acknowledgement === undefined ? null : (
        <p className="aria-note__ack" role="status">
          {props.acknowledgement}
        </p>
      )}
      <h3 className="aria-note__heading">{WRITING_COPY.noteHeading}</h3>
      <p className="aria-note__note">{props.note}</p>
      <p className="aria-note__reason">
        <span>{WRITING_COPY.why}</span> {props.reason}
      </p>
      <figure className="aria-note__draft">
        <figcaption>{WRITING_COPY.yourWriting}</figcaption>
        {/* Shown as plain text, never as markup: the child's writing is stored raw. */}
        <blockquote>{props.draft}</blockquote>
      </figure>
      <button onClick={props.onTryIt} type="button">
        {props.acknowledgement === undefined ? WRITING_COPY.tryIt : WRITING_COPY.tryAgain}
      </button>
    </section>
  );
}
