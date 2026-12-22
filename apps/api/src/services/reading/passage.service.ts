import type { Band } from '@aria/shared';

import type { AiClient } from '@/ai';
import type { PassagePromptInput } from '@/ai/prompts/types';
import { PASSAGE_BANK, bankContentId, type BankPassage } from '@/curriculum/reading/passage-bank';
import { PHONICS_PATTERNS } from '@/curriculum/reading/phonics-patterns.data';
import { ValidationError } from '@/errors';
import type { Clock } from '@/lib/clock';
import type { Logger } from '@/lib/logger';
import { scrubLearnerContext } from '@/privacy';
import type { QualityGate } from '@/quality';
import type { PassageRepository } from '@/repositories/passage.repository';
import type { TaughtPatterns } from '@/types/reading';

import { checkGenerated, gatePassage, patternsOf } from './passage-check';
import { LENGTH_BUCKETS, passageCacheKey } from './passage-key';

import type { TaughtPatternsService } from './taught-patterns.service';

/**
 * P4-03: a passage this child can read today. The cache for their taught set, then the
 * reviewed bank, then a generation that passes the gate and the decodable filter (one retry,
 * told which words failed), then the widest bank passage they can read. Never a passage that
 * fails the filter; `null` only when nothing in the bank fits, which the policy answers by
 * teaching a sound first.
 */
export type ResolvedPassage = Readonly<{
  contentId: string;
  text: string;
  source: 'cache' | 'bank' | 'generated' | 'bank-fallback';
}>;

export type PassageRequest = Readonly<{
  studentId: string;
  target: string;
  band: Band;
  signal?: AbortSignal;
}>;

type Deps = Readonly<{
  taught: Pick<TaughtPatternsService, 'taughtPatternsFor'>;
  passages: PassageRepository;
  ai: Pick<AiClient, 'run'> | null;
  gate: QualityGate;
  clock: Clock;
  logger: Pick<Logger, 'warn' | 'error'>;
}>;

/** One request's facts, shared by every step of the lookup. */
type Lookup = Readonly<{
  key: string;
  taught: TaughtPatterns;
  request: PassageRequest;
  fresh(text: string): boolean;
}>;

/** The last three readings a fresh passage must not repeat. */
const RECENT = 3;

export function createPassageService(deps: Deps): Readonly<{
  resolvePassage(request: PassageRequest): Promise<ResolvedPassage | null>;
}> {
  return { resolvePassage: (request) => resolvePassage(deps, request) };
}

async function resolvePassage(
  deps: Deps,
  request: PassageRequest,
): Promise<ResolvedPassage | null> {
  const taught = await deps.taught.taughtPatternsFor(request.studentId);
  const codes = new Set(taught.patterns.map((pattern) => pattern.code));
  if (codes.size === 0) return null;
  if (!codes.has(request.target)) {
    deps.logger.error(
      { event: 'passage_target_untaught', target: request.target },
      'A passage was asked for a pattern the child has not been taught',
    );
    throw new ValidationError(`passage target ${request.target} is not taught`);
  }
  const recent = new Set(await deps.passages.recentlyRead(request.studentId, RECENT));
  const look: Lookup = {
    key: passageCacheKey(taught, request.target, request.band),
    taught,
    request,
    fresh: (text) => !recent.has(text),
  };
  const found =
    (await fromCache(deps, look)) ??
    (await fromBank(
      deps,
      look,
      (passage) => passage.target === request.target && look.fresh(passage.text),
      'bank',
    )) ??
    (await generated(deps, look)) ??
    (await fromBank(deps, look, () => true, 'bank-fallback'));
  return found;
}

async function fromCache(deps: Deps, look: Lookup): Promise<ResolvedPassage | null> {
  const { key, taught, request, fresh } = look;
  for (const stored of await deps.passages.findByKey(key)) {
    if (!fresh(stored.text)) continue;
    if (!gatePassage(deps.gate, { text: stored.text, taught, band: request.band, reviewed: false }))
      continue;
    await deps.passages.markUsed(stored.contentId);
    return { contentId: stored.contentId, text: stored.text, source: 'cache' };
  }
  return null;
}

/** A reviewed passage whose patterns are all taught, widest set first, so it practises most. */
async function fromBank(
  deps: Deps,
  look: Lookup,
  wanted: (passage: BankPassage) => boolean,
  source: 'bank' | 'bank-fallback',
): Promise<ResolvedPassage | null> {
  const { taught, request } = look;
  const codes = new Set(taught.patterns.map((pattern) => pattern.code));
  // P4-04: a passage a reading showed was not decodable after all is never served again.
  const unverified = await deps.passages.listUnverified();
  const candidates = PASSAGE_BANK.filter(
    (passage) =>
      passage.patterns.every((code) => codes.has(code)) &&
      !unverified.has(bankContentId(passage.id)) &&
      wanted(passage),
  ).sort((left, right) => right.patterns.length - left.patterns.length);
  for (const passage of candidates) {
    if (!gatePassage(deps.gate, { text: passage.text, taught, band: request.band, reviewed: true }))
      continue;
    const contentId = bankContentId(passage.id);
    await deps.passages.markUsed(contentId);
    return { contentId, text: passage.text, source };
  }
  return null;
}

async function generated(deps: Deps, look: Lookup): Promise<ResolvedPassage | null> {
  const { key, taught, request, fresh } = look;
  if (deps.ai === null) return null;
  let avoidWords: readonly string[] = [];
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const result = await deps.ai.run('passage', promptInput(taught, request, avoidWords), {
        studentId: request.studentId,
        ...(request.signal === undefined ? {} : { signal: request.signal }),
      });
      const text = result.data.text;
      const verdict = checkGenerated(deps.gate, {
        text,
        taught,
        band: request.band,
        target: request.target,
      });
      if (verdict.ok && fresh(text)) {
        const stored = await deps.passages.insertGenerated({
          cacheKey: key,
          skillCode: skillOf(request.target),
          band: request.band,
          text,
          target: request.target,
          patterns: patternsOf(text, taught),
          sourceModel: result.metadata.model,
          promptVersion: result.metadata.promptVersion,
          at: deps.clock.now(),
        });
        return { contentId: stored.contentId, text, source: 'generated' };
      }
      avoidWords = verdict.offendingWords;
    } catch (error) {
      deps.logger.warn(
        { err: error, event: 'passage_generation_failed' },
        'Passage generation failed; the bank was used',
      );
      return null;
    }
  }
  return null;
}

/** What the model is told: the graphemes and sight words this child owns, and what to feature. */
export function promptInput(
  taught: TaughtPatterns,
  request: PassageRequest,
  avoidWords: readonly string[],
): PassagePromptInput {
  const target = PHONICS_PATTERNS.find((pattern) => pattern.code === request.target);
  const bucket = LENGTH_BUCKETS[request.band];
  return {
    context: scrubLearnerContext(
      { identifiers: {}, gradeBand: request.band },
      { pseudonym: 'omit' },
    ),
    graphemes: [...new Set(taught.patterns.flatMap((pattern) => pattern.graphemes))],
    sightWords: [...taught.sightWords],
    target: {
      code: request.target,
      name: target?.name ?? request.target,
      examples: [...(target?.examples ?? [request.target.toLowerCase()])],
    },
    minWords: bucket.min,
    maxWords: bucket.max,
    ...(avoidWords.length === 0 ? {} : { avoidWords: [...new Set(avoidWords)] }),
  };
}

function skillOf(target: string): string {
  return PHONICS_PATTERNS.find((pattern) => pattern.code === target)?.skillCode ?? 'PH.CVC';
}
