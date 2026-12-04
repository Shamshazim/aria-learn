import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import type { BillingEvent } from '@/billing/billing.types';
import { createConsentCheckService } from '@/billing/consent-check.service';
import type { PaymentProvider } from '@/billing/payment-provider.port';
import { uuidGenerator } from '@/lib/ids';
import type { CloudDisclosureService } from '@/privacy/disclosure/cloud-disclosure.service';
import { createConsentRecordRepository } from '@/repositories/consent-record.repository';
import { createParentRepository } from '@/repositories/parent.repository';
import { createSubscriptionRepository } from '@/repositories/subscription.repository';

import { createTestDatabase, shouldSkipDatabaseTests } from './db.harness';

import type { TestDatabase } from './db.harness';

/**
 * P0-28 by card check, over the real tables: a paid check is refunded and becomes one
 * verifiable consent record; a replay records nothing more; a refund that fails records nothing.
 */
const suite = shouldSkipDatabaseTests() ? describe.skip : describe;
const NOW = new Date('2026-12-02T10:00:00.000Z');

suite('verifiable consent by card check', () => {
  let database: TestDatabase;
  let parentId: string;

  beforeAll(async () => {
    database = await createTestDatabase();
  }, 60_000);

  afterAll(async () => {
    await database.drop();
  });

  beforeEach(async () => {
    await database.truncateAll();
    parentId = (
      await createParentRepository({ db: database.db, ids: uuidGenerator }).insert({
        email: null,
        displayName: 'Parent',
      })
    ).id;
  });

  function build(refund: PaymentProvider['refund'] = () => Promise.resolve()) {
    const provider = {
      refund: vi.fn(refund),
      createConsentCheck: vi.fn(() => Promise.resolve({ url: 'https://checkout.stripe.test/c' })),
    } as unknown as PaymentProvider;
    const disclosures: CloudDisclosureService = {
      statusFor: () =>
        Promise.resolve({
          disclosure: { version: 'cd-current00000', vendors: [], childData: [] },
          accepted: true,
        }),
      accept: () => Promise.resolve(),
      requireAccepted: () => Promise.resolve(),
    };
    const service = createConsentCheckService({
      pool: database.pool,
      provider,
      disclosures,
      consents: createConsentRecordRepository(database.db),
      subscriptions: createSubscriptionRepository(database.db),
      clock: { now: () => NOW },
      ids: uuidGenerator,
    });
    return { service, provider };
  }

  const paid = (): BillingEvent => ({
    id: 'evt_consent_1',
    at: NOW,
    kind: 'consent_verified',
    parentId,
    customerId: null,
    subscriptionId: null,
    plan: null,
    status: null,
    currentPeriodEnd: null,
    cancelAtPeriodEnd: false,
    paymentId: 'pi_1',
    disclosureVersion: 'cd-current00000',
  });

  const consents = () => createConsentRecordRepository(database.db).listByParent(parentId);

  it('refunds the check and records one verifiable consent, by card, with its reference', async () => {
    const { service, provider } = build();

    await expect(service.apply(paid())).resolves.toBe('applied');

    expect(provider.refund).toHaveBeenCalledWith({
      paymentId: 'pi_1',
      key: 'consent-refund-evt_consent_1',
    });
    await expect(consents()).resolves.toMatchObject([
      {
        method: 'credit_card',
        sourceReference: 'pi_1',
        disclosureVersion: 'cd-current00000',
        withdrawnAt: null,
      },
    ]);
  });

  it('records nothing more on a replay, and refunds with the same key', async () => {
    const { service, provider } = build();
    await service.apply(paid());

    await expect(service.apply(paid())).resolves.toBe('replayed');

    expect(provider.refund).toHaveBeenCalledTimes(2);
    expect(vi.mocked(provider.refund).mock.calls[1]?.[0].key).toBe('consent-refund-evt_consent_1');
    await expect(consents()).resolves.toHaveLength(1);
  });

  it('records nothing when the refund fails, so the provider’s retry does both again', async () => {
    const { service } = build(() => Promise.reject(new Error('stripe down')));

    await expect(service.apply(paid())).rejects.toThrow('stripe down');

    await expect(consents()).resolves.toEqual([]);
  });

  it('starts a check only with the disclosure version the parent accepted', async () => {
    const { service, provider } = build();

    await service.start(parentId);

    expect(provider.createConsentCheck).toHaveBeenCalledWith({
      parentId,
      disclosureVersion: 'cd-current00000',
    });
  });
});
