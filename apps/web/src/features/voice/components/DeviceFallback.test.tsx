import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { DeviceFallback } from '@/features/voice/components/DeviceFallback';
import type { VoiceBlocker } from '@/features/voice/model/device-capabilities';

const BLOCKERS: readonly VoiceBlocker[] = ['no-webrtc', 'mic-denied', 'no-microphone', 'mic-busy'];

describe('DeviceFallback', () => {
  it.each(BLOCKERS)(
    'for %s, says taps and typing work and never asks the child to tap Aria',
    (blocker) => {
      render(<DeviceFallback blocker={blocker} />);

      const notice = screen.getByRole('status', { name: /Taps and typing work/u });
      expect(notice).toHaveTextContent('For a grown-up:');
      expect(notice).not.toHaveTextContent(/tap (on )?aria|click/iu);
      expect(screen.queryByRole('button')).not.toBeInTheDocument();
    },
  );

  it('tells a grown-up a school device may need its administrator', () => {
    render(<DeviceFallback blocker="mic-denied" />);

    expect(screen.getByRole('status')).toHaveTextContent(/administrator/u);
  });
});
