import { useState } from 'react';

import { WRITING_COPY, WRITING_LIMITS } from '@/features/writing/copy/writing.copy';

/**
 * P4-07: where the child writes. Middle band: a big box under a prompt Aria can read aloud.
 * Senior band: a longer workpad. What is typed is sent exactly as written; over the limit the
 * send waits and nothing is cut.
 */
export function WritingBox(props: {
  band: 'middle' | 'senior';
  prompt: string;
  initialText?: string;
  submitLabel: string;
  sending: boolean;
  tooLong: boolean;
  onSubmit: (text: string) => void;
}): React.JSX.Element {
  const [text, setText] = useState(props.initialText ?? '');
  const limit = WRITING_LIMITS[props.band];
  const over = text.length > limit;
  const empty = text.trim() === '';
  return (
    <form
      className={`writing-box writing-box--${props.band}`}
      onSubmit={(event) => {
        event.preventDefault();
        if (!empty && !over && !props.sending) props.onSubmit(text);
      }}
    >
      <div className="writing-box__prompt-row">
        <label className="writing-box__prompt" htmlFor="writing-box">
          {props.prompt}
        </label>
        {props.band === 'middle' ? <HearButton text={props.prompt} /> : null}
      </div>
      <textarea
        aria-describedby="writing-box-count"
        autoComplete="off"
        id="writing-box"
        onChange={(event) => {
          setText(event.target.value);
        }}
        rows={props.band === 'middle' ? 6 : 14}
        spellCheck
        value={text}
      />
      <p
        className={over ? 'writing-box__count writing-box__count--over' : 'writing-box__count'}
        id="writing-box-count"
      >
        {text.length} / {limit}
      </p>
      {props.tooLong || over ? (
        <p className="writing-box__gentle" role="status">
          {WRITING_COPY.tooLong}
        </p>
      ) : null}
      <button disabled={empty || over || props.sending} type="submit">
        {props.sending ? WRITING_COPY.sending : props.submitLabel}
      </button>
    </form>
  );
}

/** Reads the prompt aloud where the browser can; absent, not broken, where it cannot. */
function HearButton(props: { text: string }): React.JSX.Element | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
  return (
    <button
      className="writing-box__hear"
      onClick={() => {
        window.speechSynthesis.cancel();
        window.speechSynthesis.speak(new SpeechSynthesisUtterance(props.text));
      }}
      type="button"
    >
      {WRITING_COPY.hear}
    </button>
  );
}
