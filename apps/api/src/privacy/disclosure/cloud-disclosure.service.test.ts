import { describe, expect, it } from 'vitest';

import type { CloudDisclosure } from '@/privacy/disclosure/cloud-disclosure';
import { createCloudDisclosureService } from '@/privacy/disclosure/cloud-disclosure.service';

const DISCLOSURE: CloudDisclosure = { version: 'cd-current00000', vendors: [], childData: [] };

function build(accepted: string | null) {
  const stored = new Map<string, string>(accepted === null ? [] : [['parent-1', accepted]]);
  const service = createCloudDisclosureService({
    disclosure: DISCLOSURE,
    clock: { now: () => new Date('2026-12-01T10:00:00.000Z') },
    repository: {
      acceptedVersion: (parentId) => Promise.resolve(stored.get(parentId) ?? null),
      accept: (parentId, version) => {
        stored.set(parentId, version);
        return Promise.resolve();
      },
    },
  });
  return { service, stored };
}

describe('accepting the cloud disclosure (X-02)', () => {
  it('blocks a new child until the current disclosure is accepted, then lets it through', async () => {
    const { service } = build(null);

    await expect(service.requireAccepted('parent-1')).rejects.toMatchObject({
      code: 'DISCLOSURE_REQUIRED',
      status: 403,
    });
    await service.accept('parent-1', DISCLOSURE.version);
    await expect(service.requireAccepted('parent-1')).resolves.toBeUndefined();
  });

  it('asks again when the parent accepted an older wording', async () => {
    const { service } = build('cd-older0000000');

    await expect(service.statusFor('parent-1')).resolves.toMatchObject({ accepted: false });
    await expect(service.requireAccepted('parent-1')).rejects.toMatchObject({
      code: 'DISCLOSURE_REQUIRED',
    });
  });

  it('refuses to record a version the parent was not shown', async () => {
    const { service, stored } = build(null);

    await expect(service.accept('parent-1', 'cd-older0000000')).rejects.toMatchObject({
      status: 409,
    });
    expect(stored.size).toBe(0);
  });
});
