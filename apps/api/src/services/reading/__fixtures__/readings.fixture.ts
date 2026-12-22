import type { WordTiming } from '@aria/voice';

/**
 * P4-04: what a recogniser hands back for a child reading `passage`: each word with a
 * timestamp and a confidence. `say` replaces words by index (a substitution), `skip` leaves
 * them out (an omission), and `add` inserts spoken words after an index (a self-correction).
 */
export function spoken(
  passage: string,
  options: Readonly<{
    say?: Readonly<Record<number, string>>;
    skip?: readonly number[];
    add?: Readonly<Record<number, readonly string[]>>;
    confidence?: number;
    msPerWord?: number;
  }> = {},
): readonly WordTiming[] {
  const words = passage.toLowerCase().match(/[a-z']+/g) ?? [];
  const confidence = options.confidence ?? 0.95;
  const step = options.msPerWord ?? 1000;
  const out: WordTiming[] = [];
  words.forEach((word, index) => {
    for (const extra of options.add?.[index] ?? []) {
      out.push({
        text: extra,
        startMs: out.length * step,
        endMs: out.length * step + step,
        confidence,
      });
    }
    if (options.skip?.includes(index) === true) return;
    const text = options.say?.[index] ?? word;
    out.push({ text, startMs: out.length * step, endMs: out.length * step + step, confidence });
  });
  return out;
}
