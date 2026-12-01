import { describe, expect, it, vi } from 'vitest';

import { resumeWhenVisible, unlockOnNextTap } from '@/features/voice/model/audio-unlock';

describe('unlockOnNextTap', () => {
  it('starts once, on the first tap, and then stops listening', () => {
    const target = new EventTarget();
    const start = vi.fn(() => Promise.resolve());
    unlockOnNextTap(target, start);

    target.dispatchEvent(new Event('pointerdown'));
    target.dispatchEvent(new Event('pointerdown'));
    target.dispatchEvent(new Event('keydown'));

    expect(start).toHaveBeenCalledTimes(1);
  });

  it('accepts a key press, for a child using a keyboard', () => {
    const target = new EventTarget();
    const start = vi.fn(() => Promise.resolve());
    unlockOnNextTap(target, start);

    target.dispatchEvent(new Event('keydown'));

    expect(start).toHaveBeenCalledTimes(1);
  });

  it('does nothing once cancelled', () => {
    const target = new EventTarget();
    const start = vi.fn(() => Promise.resolve());
    unlockOnNextTap(target, start)();

    target.dispatchEvent(new Event('pointerdown'));

    expect(start).not.toHaveBeenCalled();
  });

  it('swallows a start that fails again, so a tap never throws', async () => {
    const target = new EventTarget();
    unlockOnNextTap(target, () => Promise.reject(new Error('still blocked')));

    expect(() => target.dispatchEvent(new Event('pointerdown'))).not.toThrow();
    await Promise.resolve();
  });
});

function page(visibilityState: DocumentVisibilityState) {
  return Object.assign(new EventTarget(), { visibilityState });
}

describe('resumeWhenVisible', () => {
  it('resumes a suspended context when the page is visible again', () => {
    const target = page('visible');
    const context = { state: 'suspended', resume: vi.fn(() => Promise.resolve()) };
    resumeWhenVisible(target, context);

    target.dispatchEvent(new Event('visibilitychange'));

    expect(context.resume).toHaveBeenCalledTimes(1);
  });

  it('leaves a running context, and a hidden page, alone', () => {
    const hidden = page('hidden');
    const running = { state: 'running', resume: vi.fn(() => Promise.resolve()) };
    const suspended = { state: 'suspended', resume: vi.fn(() => Promise.resolve()) };
    const visible = page('visible');
    resumeWhenVisible(visible, running);
    resumeWhenVisible(hidden, suspended);

    visible.dispatchEvent(new Event('visibilitychange'));
    hidden.dispatchEvent(new Event('visibilitychange'));

    expect(running.resume).not.toHaveBeenCalled();
    expect(suspended.resume).not.toHaveBeenCalled();
  });

  it('falls back to the next tap when the browser refuses to resume', async () => {
    const target = page('visible');
    const resume = vi
      .fn<() => Promise<void>>()
      .mockRejectedValueOnce(new Error('needs a gesture'))
      .mockResolvedValue(undefined);
    resumeWhenVisible(target, { state: 'suspended', resume });

    target.dispatchEvent(new Event('visibilitychange'));
    await vi.waitFor(() => {
      expect(resume).toHaveBeenCalledTimes(1);
    });
    await Promise.resolve();
    target.dispatchEvent(new Event('pointerdown'));

    expect(resume).toHaveBeenCalledTimes(2);
  });

  it('stops listening when disposed', () => {
    const target = page('visible');
    const context = { state: 'suspended', resume: vi.fn(() => Promise.resolve()) };
    resumeWhenVisible(target, context)();

    target.dispatchEvent(new Event('visibilitychange'));

    expect(context.resume).not.toHaveBeenCalled();
  });
});
