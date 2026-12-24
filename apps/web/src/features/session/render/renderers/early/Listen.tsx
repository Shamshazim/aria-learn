import type { TutorMove } from '@aria/shared';

import { isReadAloud } from '@/features/session/model/read-aloud';
import { PassageReader } from '@/features/session/render/renderers/shared/PassageReader';

export function EarlyListen(props: { move: TutorMove }): React.JSX.Element {
  const microphone = (
    <div aria-label="Talk to Aria" className="early-listen" role="img">
      <span aria-hidden="true">🎤</span>
      <span className="visually-hidden">{props.move.speech?.text ?? 'Talk to me'}</span>
    </div>
  );
  // P4-08: "Read this to me" needs the passage in front of the child, big, above the mic.
  const passage = props.move.display.find((content) => content.type === 'passage');
  if (passage === undefined) return microphone;
  return (
    <div className="early-listen-read">
      <PassageReader
        band="early"
        body={passage.body}
        following={isReadAloud(props.move)}
        title={passage.title}
      />
      {microphone}
    </div>
  );
}
