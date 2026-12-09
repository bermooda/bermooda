// app/core/store-credit/index.test.server.js

import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { StoreCreditLedger } from '#/libs/db/schema/index.server.js';

import { db, resetDatabase } from '#/test/helpers/db.js';
import { clearAllMocks, fn, mockModule } from '#/test/helpers/mock.js';
import { insertCustomer, insertRow } from '#/test/helpers/rows.js';

await mockModule('#/utils/logger.server.js', {
  default: { info: fn(), error: fn(), warn: fn() },
});

const {
  getCustomerStoreCreditSummary,
  getStoreCreditBalance,
  issueStoreCredit,
  listLedgerEntries,
  parseIssueStoreCreditInput,
  redeemStoreCredit,
  resolveStoreCreditRedemption,
} = await import('#/core/store-credit/index.server.js');

describe('store-credit', () => {
  /** @type {string} */
  let customerId;

  beforeEach(async () => {
    await resetDatabase();
    clearAllMocks();
    customerId = (await insertCustomer()).id;
  });

  /**
   * @param {number} balanceAfterCents
   * @param {Date} [createdAt]
   */
  function insertEntry(balanceAfterCents, createdAt = new Date()) {
    return insertRow(StoreCreditLedger, {
      customerId,
      amountCents: balanceAfterCents,
      balanceAfterCents,
      createdAt,
    });
  }

  describe('parseIssueStoreCreditInput', () => {
    it('parses admin form values', () => {
      expect(
        parseIssueStoreCreditInput({
          amountCents: '2500',
          reason: ' Goodwill ',
          referenceType: 'admin',
          referenceId: 'user-1',
        })
      ).toEqual({
        amountCents: 2500,
        reason: 'Goodwill',
        referenceType: 'admin',
        referenceId: 'user-1',
      });
    });

    it('defaults missing fields to null', () => {
      expect(parseIssueStoreCreditInput({ amountCents: 100 })).toEqual({
        amountCents: 100,
        reason: null,
        referenceType: null,
        referenceId: null,
      });
    });
  });

  it('getStoreCreditBalance returns 0 when no entries', async () => {
    expect(await getStoreCreditBalance(customerId)).toBe(0);
  });

  it('getStoreCreditBalance returns the latest balance', async () => {
    await insertEntry(1500, new Date('2026-01-02'));
    await insertEntry(700, new Date('2026-01-01'));
    expect(await getStoreCreditBalance(customerId)).toBe(1500);
  });

  it('getCustomerStoreCreditSummary returns zero without customer', async () => {
    expect(await getCustomerStoreCreditSummary()).toEqual({ balance: 0 });
  });

  it('getCustomerStoreCreditSummary returns balance', async () => {
    await insertEntry(900);
    expect(await getCustomerStoreCreditSummary(customerId)).toEqual({
      balance: 900,
    });
  });

  it('issueStoreCredit creates positive ledger entry', async () => {
    const entry = await issueStoreCredit(customerId, {
      amountCents: 1000,
      reason: 'Return',
      referenceType: 'return',
      referenceId: 'ret-1',
    });

    expect(entry).toMatchObject({
      customerId,
      amountCents: 1000,
      balanceAfterCents: 1000,
      reason: 'Return',
      referenceType: 'return',
      referenceId: 'ret-1',
    });
  });

  it('issueStoreCredit rejects invalid amount', async () => {
    await expect(
      issueStoreCredit(customerId, { amountCents: 0 })
    ).rejects.toThrow('INVALID_CREDIT_AMOUNT');
  });

  it('redeemStoreCredit creates negative ledger entry', async () => {
    await insertEntry(2000, new Date('2026-01-01'));

    const entry = await redeemStoreCredit(customerId, { amountCents: 500 });

    expect(entry).toMatchObject({ amountCents: -500, balanceAfterCents: 1500 });
    expect(await getStoreCreditBalance(customerId)).toBe(1500);
  });

  it('redeemStoreCredit writes through a transaction', async () => {
    await insertEntry(2000, new Date('2026-01-01'));

    await expect(
      db.transaction(async (tx) => {
        await redeemStoreCredit(customerId, { amountCents: 500 }, tx);
        tx.rollback();
      })
    ).rejects.toThrow();

    expect(await getStoreCreditBalance(customerId)).toBe(2000);
  });

  it('redeemStoreCredit rejects insufficient balance', async () => {
    await insertEntry(100);
    await expect(
      redeemStoreCredit(customerId, { amountCents: 500 })
    ).rejects.toThrow('INSUFFICIENT_STORE_CREDIT');
  });

  it('listLedgerEntries returns paginated entries, newest first', async () => {
    const older = await insertEntry(100, new Date('2026-01-01'));
    const newer = await insertEntry(200, new Date('2026-01-02'));

    const first = await listLedgerEntries(customerId, { limit: 1 });
    const second = await listLedgerEntries(customerId, { page: 2, limit: 1 });

    expect(first).toEqual({ entries: [newer], total: 2 });
    expect(second.entries).toEqual([older]);
  });

  describe('resolveStoreCreditRedemption', () => {
    it('caps redemption by balance and remaining total', async () => {
      await insertEntry(2000);

      const result = await resolveStoreCreditRedemption(customerId, 1500, 1000);
      expect(result).toEqual({ storeCreditCents: 1000 });
    });

    it('returns zero when no customer or remaining total', async () => {
      expect(await resolveStoreCreditRedemption(null, 500, 1000)).toEqual({
        storeCreditCents: 0,
      });
      expect(await resolveStoreCreditRedemption(customerId, 500, 0)).toEqual({
        storeCreditCents: 0,
      });
    });
  });
});
