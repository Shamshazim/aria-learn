import { describe, expect, it, vi } from 'vitest';

import { listenMoveSchema, type Band } from '@aria/shared';

import { createAiClient, type SpendService } from '@/ai';
import type { LlmResponse } from '@/ai/provider';
import { PASSAGE_BANK } from '@/curriculum/reading/passage-bank';
import { PHONICS_PATTERNS } from '@/curriculum/reading/phonics-patterns.data';
import { sightWordsThrough } from '@/curriculum/reading/sight-words.data';
import { sequentialUuids } from '@/lib/ids';
import { createQualityGate, type QualityGate } from '@/quality';
import { checkDecodable } from '@/quality/decodable';
import type { PassageRepository, StoredPassage } from '@/repositories/passage.repository';
import { createMoveFactory } from '@/services/moves/move-factory';
import type { TaughtPatterns } from '@/types/reading';

import { passageCacheKey } from './passage-key';
import { createPassageService, type ResolvedPassage } from './passage.service';
import { readAloudMove } from './read-aloud-move';

const STUDENT = '00000000-0000-4000-8000-000000000001';
const LADDER = PHONICS_PATTERNS.filter((pattern) => pattern.rung <= 4);

function taughtThrough(code: string): TaughtPatterns {
  const last = PHONICS_PATTERNS.find((pattern) => pattern.code === code);
  if (last === undefined) throw new Error(code);
  const patterns = PHONICS_PATTERNS.filter((pattern) => pattern.sortOrder <= last.sortOrder).map(
    (pattern) => ({ ...pattern, id: pattern.code }),
  );
  return { patterns, sightWords: sightWordsThrough(last.rung), rung: last.rung };
}

function memoryPassages(
  recent: readonly string[] = [],
): PassageRepository & { rows: StoredPassage[] } {
  const rows: (StoredPassage & { key: string })[] = [];
  const ids = sequentialUuids();
  const repository = {
    rows,
    withDb: () => repository,
    upsertBank: () => Promise.resolve(),
    insertGenerated: (input: Parameters<PassageRepository['insertGenerated']>[0]) => {
      const row = {
        contentId: ids.next(),
        text: input.text,
        target: input.target,
        patterns: input.patterns,
        source: 'generated' as const,
        key: input.cacheKey,
      };
      rows.push(row);
      return Promise.resolve(row);
    },
    findByKey: (key: string) => Promise.resolve(rows.filter((row) => row.key === key)),
    recentlyRead: () => Promise.resolve(recent),
    markUsed: () => Promise.resolve(),
    markUnverified: () => Promise.resolve(),
    listUnverified: () => Promise.resolve(new Set<string>()),
  };
  return repository;
}

const noSpend: SpendService = {
  assertWithinCap: () => Promise.resolve(),
  record: () => Promise.resolve(),
  recordCachedHit: () => Promise.resolve(),
  report: () => Promise.resolve({ totalTodayUsd: 0, studentsAtCap: 0, students: [] }),
};

/** A model with scripted replies; the provider is passed inline, as only the client may name it. */
function scripted(texts: readonly string[]) {
  const prompts: string[] = [];
  let call = 0;
  const answer = (): Promise<LlmResponse> => {
    const text = texts[Math.min(call, texts.length - 1)] ?? '';
    call += 1;
    return Promise.resolve({
      text: JSON.stringify({ text }),
      endpointName: 'scripted',
      model: 'scripted',
      tokensIn: 0,
      tokensOut: 0,
      costUsd: 0,
      latencyMs: 0,
      finishReason: 'stop',
    });
  };
  const ai = createAiClient({
    provider: {
      complete: (request) => {
        prompts.push(request.user);
        return answer();
      },
      stream: async function* (request) {
        prompts.push(request.user);
        yield { kind: 'complete', response: await answer() } as const;
      },
    },
    accounting: noSpend,
    now: () => 0,
  });
  return { ai, prompts };
}

/** The real gate, counting the passing decodable verdicts it hands out. */
function countingGate(): { gate: QualityGate; decodablePasses: () => number } {
  const real = createQualityGate(() => ({ safe: true, categories: [] }));
  let passes = 0;
  const gate: QualityGate = (input) => {
    const verdict = real(input);
    if (verdict.checks.some((check) => check.check === 'decodable' && check.passed)) passes += 1;
    return verdict;
  };
  return { gate, decodablePasses: () => passes };
}

function service(
  taught: TaughtPatterns,
  options: Partial<Parameters<typeof createPassageService>[0]> = {},
) {
  return createPassageService({
    taught: { taughtPatternsFor: () => Promise.resolve(taught) },
    passages: memoryPassages(),
    ai: null,
    gate: createQualityGate(() => ({ safe: true, categories: [] })),
    clock: { now: () => new Date('2026-12-21T10:00:00.000Z') },
    logger: { warn: vi.fn(), error: vi.fn() },
    ...options,
  });
}

const request = (target: string, band: Band = 'early') => ({ studentId: STUDENT, target, band });

/** Every bank passage for a target, read recently: the bank has nothing fresh, so the model is asked. */
const readAllBanked = (target: string): readonly string[] =>
  PASSAGE_BANK.filter((passage) => passage.target === target).map((passage) => passage.text);

describe('resolvePassage (P4-03)', () => {
  it.each(LADDER.map((pattern) => pattern.code))(
    'with every model off, still gives a decodable passage to a child taught through %s',
    async (code) => {
      const taught = taughtThrough(code);
      const { gate, decodablePasses } = countingGate();
      const passage = await service(taught, { gate }).resolvePassage(request(code));
      expect(passage).not.toBeNull();
      expect(checkDecodable({ text: passage?.text ?? '', taught })).toEqual({ ok: true });
      expect(decodablePasses()).toBeGreaterThanOrEqual(1);
    },
  );

  it('serves a passage that passed generation from the cache the next time', async () => {
    const taught = taughtThrough('CVC_SHORT_A');
    const passages = memoryPassages(readAllBanked('CVC_SHORT_A'));
    const text =
      'Dad had a cat. The cat sat. The cat had a nap. Dad ran to the cat. A cat can nap.';
    const { ai } = scripted([text]);
    const first = await service(taught, { passages, ai }).resolvePassage(request('CVC_SHORT_A'));
    expect(first).toMatchObject({ source: 'generated', text });
    expect(passages.rows[0]?.patterns).toEqual(['CVC_SHORT_A']);
    const again = await service(taught, { passages, ai: null }).resolvePassage(
      request('CVC_SHORT_A'),
    );
    expect(again).toMatchObject({ source: 'cache', text });
  });

  it('retries once, telling the model which words failed, then falls back to the bank', async () => {
    const taught = taughtThrough('CVC_SHORT_A');
    const { ai, prompts } = scripted(['The fish swam in the sea with the ship.']);
    const passages = memoryPassages(readAllBanked('CVC_SHORT_A'));
    const passage = await service(taught, { ai, passages }).resolvePassage(request('CVC_SHORT_A'));
    expect(prompts).toHaveLength(2);
    expect(prompts[0]).not.toMatch(/cannot read yet/);
    expect(prompts[1]).toMatch(/cannot read yet: .*fish.*Do not use them\./);
    expect(passage?.source).toBe('bank-fallback');
    expect(checkDecodable({ text: passage?.text ?? '', taught })).toEqual({ ok: true });
  });

  it('never hands a child a passage they just read', async () => {
    const taught = taughtThrough('CVC_SHORT_A');
    const banked = PASSAGE_BANK.filter((passage) => passage.target === 'CVC_SHORT_A');
    const recent = banked.slice(0, 3).map((passage) => passage.text);
    const passage = await service(taught, { passages: memoryPassages(recent) }).resolvePassage(
      request('CVC_SHORT_A'),
    );
    expect(recent).not.toContain(passage?.text);
  });

  it('has nothing to read for a child taught nothing, and refuses an untaught target', async () => {
    const empty: TaughtPatterns = { patterns: [], sightWords: sightWordsThrough(0), rung: 0 };
    await expect(service(empty).resolvePassage(request('CVC_SHORT_A'))).resolves.toBeNull();
    await expect(
      service(taughtThrough('CVC_SHORT_A')).resolvePassage(request('CVC_SHORT_E')),
    ).rejects.toMatchObject({ status: 400 });
  });
});

describe('the passage cache key (P4-03)', () => {
  it('is the same whatever order the patterns were taught in, and differs for another set', () => {
    const taught = taughtThrough('CVC_SHORT_O');
    const reversed = { ...taught, patterns: [...taught.patterns].reverse() };
    expect(passageCacheKey(reversed, 'CVC_SHORT_O', 'early')).toBe(
      passageCacheKey(taught, 'CVC_SHORT_O', 'early'),
    );
    expect(passageCacheKey(taughtThrough('CVC_SHORT_U'), 'CVC_SHORT_O', 'early')).not.toBe(
      passageCacheKey(taught, 'CVC_SHORT_O', 'early'),
    );
    expect(passageCacheKey(taught, 'CVC_SHORT_A', 'early')).not.toBe(
      passageCacheKey(taught, 'CVC_SHORT_O', 'early'),
    );
    expect(passageCacheKey(taught, 'CVC_SHORT_O', 'middle')).not.toBe(
      passageCacheKey(taught, 'CVC_SHORT_O', 'early'),
    );
  });
});

describe('the read-aloud move (P4-03)', () => {
  it('is a LISTEN for reading aloud with the passage, and never a vocabulary hint', () => {
    const passage: ResolvedPassage = {
      contentId: 'c1',
      text: PASSAGE_BANK[0]?.text ?? '',
      source: 'bank',
    };
    const move = readAloudMove(
      createMoveFactory({ ids: sequentialUuids(), clock: { now: () => new Date() } }),
      { skillId: 'PH.CVC', passage },
    );
    expect(listenMoveSchema.parse(move)).toMatchObject({
      purpose: 'read_aloud',
      display: [{ type: 'passage', body: passage.text }],
    });
    expect('vocabularyHint' in move).toBe(false);
  });
});
