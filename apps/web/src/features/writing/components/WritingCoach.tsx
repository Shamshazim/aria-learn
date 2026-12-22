import type { WritingApi } from '@/features/writing/api/writing.api';
import { AriaNote } from '@/features/writing/components/AriaNote';
import { WritingBox } from '@/features/writing/components/WritingBox';
import { WRITING_COPY } from '@/features/writing/copy/writing.copy';
import { useWriting } from '@/features/writing/hooks/useWriting';

import '@/features/writing/styles/writing.css';

/**
 * P4-07, `master-plan.md` §6.2: write → one note → rewrite → be noticed. Middle and senior
 * bands only: TK–2 writes letters and words with tiles (P4-08), so no layout of theirs
 * mounts this.
 */
export function WritingCoach(props: {
  api: WritingApi;
  band: 'middle' | 'senior';
  sessionId: string;
}): React.JSX.Element {
  const loop = useWriting(props.api, props.sessionId);
  return (
    <section
      aria-label={WRITING_COPY.heading}
      className={`writing-coach writing-coach--${props.band}`}
    >
      <h2 className="writing-coach__heading">{WRITING_COPY.heading}</h2>
      <StepView band={props.band} loop={loop} />
    </section>
  );
}

/** Exactly one thing to do at a time: write, read the one note, rewrite, or hear the change. */
function StepView(props: {
  band: 'middle' | 'senior';
  loop: ReturnType<typeof useWriting>;
}): React.JSX.Element {
  const { state, send, tryIt, restart } = props.loop;
  const step = state.step;
  const box = { band: props.band, sending: state.sending, tooLong: state.tooLong };
  switch (step.kind) {
    case 'loading':
      return <p role="status">{WRITING_COPY.loading}</p>;
    case 'unavailable':
      return <p role="status">{WRITING_COPY.unavailable}</p>;
    case 'writing':
      return (
        <WritingBox
          {...box}
          onSubmit={(text) => void send(text)}
          prompt={step.prompt}
          submitLabel={WRITING_COPY.send}
        />
      );
    case 'note':
    case 'noticed':
      return (
        <AriaNote
          {...(step.kind === 'noticed' ? { acknowledgement: step.acknowledgement } : {})}
          draft={step.draft}
          note={step.note}
          onTryIt={tryIt}
          reason={step.reason}
        />
      );
    case 'rewriting':
      return (
        <>
          <p className="writing-coach__reminder">{step.note}</p>
          <WritingBox
            {...box}
            initialText={step.draft}
            onSubmit={(text) => void send(text)}
            prompt={step.prompt}
            submitLabel={WRITING_COPY.sendRewrite}
          />
        </>
      );
    case 'done':
      return <DoneView acknowledgement={step.acknowledgement} onAgain={restart} />;
    case 'crisis':
      return (
        <p className="writing-coach__crisis" role="status">
          {step.say}
        </p>
      );
  }
}

/** The loop is closed: what Aria noticed, and a way to write another piece. */
function DoneView(props: { acknowledgement: string; onAgain: () => void }): React.JSX.Element {
  return (
    <div className="writing-coach__done">
      <p role="status">{props.acknowledgement}</p>
      <button onClick={props.onAgain} type="button">
        {WRITING_COPY.writeMore}
      </button>
    </div>
  );
}
