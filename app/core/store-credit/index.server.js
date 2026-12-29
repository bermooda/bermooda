// app/core/store-credit/index.server.js
// Store-credit ledger — reusable by returns (W4) and checkout tenders.

import { eq } from 'drizzle-orm';

import logger from '#/utils/logger.server.js';
import db from '#/libs/db/index.server.js';
import { lockRows } from '#/libs/db/lock/index.server.js';
import { Customer, StoreCreditLedger } from '#/libs/db/schema/index.server.js';

// ---------------------------------------------------------------------------
// Input helpers
// ---------------------------------------------------------------------------

/**
 * Parse admin/API issue payload into normalized store credit fields.
 *
 * @param {object} input
 * @returns {{ amountCents: number, reason: string|null, referenceType: string|null, referenceId: string|null }}
 */
export function parseIssueStoreCreditInput(input = {}) {
  const amountCents =
    typeof input.amountCents === 'number'
      ? input.amountCents
      : parseInt(String(input.amountCents ?? '0'), 10);

  const reason = input.reason?.toString().trim() || null;
  const referenceType = input.referenceType?.toString().trim() || null;
  const referenceId = input.referenceId?.toString().trim() || null;

  return { amountCents, reason, referenceType, referenceId };
}

// ---------------------------------------------------------------------------
// Balance + ledger
// ---------------------------------------------------------------------------

/**
 * @param {import('#/libs/db/client.server.js').DatabaseOrTransaction} client
 * @param {string} customerId
 */
async function findLatestEntry(client, customerId) {
  return client.query.storeCreditLedger.findFirst({
    where: { customerId },
    orderBy: { createdAt: 'desc' },
    columns: { balanceAfterCents: true, createdAt: true },
  });
}

/**
 * Get the current store-credit balance for a customer (latest ledger entry).
 * @param {string} customerId
 * @returns {Promise<number>} balance in cents
 */
export async function getStoreCreditBalance(customerId) {
  const latest = await findLatestEntry(db, customerId);
  return latest?.balanceAfterCents ?? 0;
}

/**
 * Load a customer's store-credit balance for checkout and admin views.
 *
 * @param {string} [customerId]
 * @returns {Promise<{ balance: number }>}
 */
export async function getCustomerStoreCreditSummary(customerId) {
  if (!customerId) {
    return { balance: 0 };
  }

  const balance = await getStoreCreditBalance(customerId);
  return { balance };
}

/**
 * Add an entry to a customer's ledger. Entries of one customer are written
 * one after the other (the customer row is locked), since each carries the
 * balance after it.
 *
 * @param {import('#/libs/db/client.server.js').Transaction | undefined} tx
 * @param {string} customerId
 * @param {{ amountCents: number, reason?: string, referenceType?: string, referenceId?: string }} params
 * @returns {Promise<typeof StoreCreditLedger.$inferSelect>}
 */
async function appendLedgerEntry(tx, customerId, params) {
  if (!tx) {
    return db.transaction((own) => appendLedgerEntry(own, customerId, params));
  }

  const { amountCents, reason, referenceType, referenceId } = params;
  await lockRows(tx, Customer, [customerId]);
  const latest = await findLatestEntry(tx, customerId);
  const balanceAfterCents = (latest?.balanceAfterCents ?? 0) + amountCents;
  if (amountCents < 0 && balanceAfterCents < 0) {
    throw new Error('INSUFFICIENT_STORE_CREDIT');
  }

  const [entry] = await tx
    .insert(StoreCreditLedger)
    .values({
      customerId,
      amountCents,
      balanceAfterCents,
      reason: reason ?? null,
      referenceType: referenceType ?? null,
      referenceId: referenceId ?? null,
      // The newest entry holds the balance: never as old as the last one.
      createdAt: new Date(
        Math.max(Date.now(), (latest?.createdAt.getTime() ?? 0) + 1)
      ),
    })
    .returning();
  return entry;
}

/**
 * List ledger entries for a customer, newest first.
 *
 * @param {string} customerId
 * @param {{ page?: number, limit?: number }} [options]
 * @returns {Promise<{ entries: object[], total: number }>}
 */
export async function listLedgerEntries(
  customerId,
  { page = 1, limit = 50 } = {}
) {
  const [entries, total] = await Promise.all([
    db.query.storeCreditLedger.findMany({
      where: { customerId },
      orderBy: { createdAt: 'desc' },
      offset: (page - 1) * limit,
      limit,
    }),
    db.$count(StoreCreditLedger, eq(StoreCreditLedger.customerId, customerId)),
  ]);

  return { entries, total };
}

/**
 * Issue store credit to a customer (positive ledger entry).
 *
 * @param {string} customerId
 * @param {{ amountCents: number, reason?: string, referenceType?: string, referenceId?: string }} params
 * @param {import('#/libs/db/client.server.js').Transaction} [tx]
 * @returns {Promise<object>} created ledger entry
 */
export async function issueStoreCredit(
  customerId,
  { amountCents, reason, referenceType, referenceId },
  tx
) {
  if (!amountCents || amountCents <= 0) {
    throw new Error('INVALID_CREDIT_AMOUNT');
  }

  const entry = await appendLedgerEntry(tx, customerId, {
    amountCents,
    reason,
    referenceType,
    referenceId,
  });

  logger.info(
    { customerId, amountCents, balanceAfterCents: entry.balanceAfterCents },
    'Store credit issued'
  );

  return entry;
}

/**
 * Redeem store credit (negative ledger entry).
 *
 * @param {string} customerId
 * @param {{ amountCents: number, reason?: string, referenceType?: string, referenceId?: string }} params
 * @param {import('#/libs/db/client.server.js').Transaction} [tx]
 * @returns {Promise<object>} created ledger entry
 */
export async function redeemStoreCredit(
  customerId,
  { amountCents, reason, referenceType, referenceId },
  tx
) {
  if (!amountCents || amountCents <= 0) {
    throw new Error('INVALID_DEBIT_AMOUNT');
  }

  const entry = await appendLedgerEntry(tx, customerId, {
    amountCents: -amountCents,
    reason,
    referenceType,
    referenceId,
  });

  logger.info(
    { customerId, amountCents, balanceAfterCents: entry.balanceAfterCents },
    'Store credit redeemed'
  );

  return entry;
}

// ---------------------------------------------------------------------------
// Checkout redemption
// ---------------------------------------------------------------------------

/**
 * Resolve store-credit discount cents from requested amount.
 *
 * @param {string} customerId
 * @param {number} requestedCents
 * @param {number} remainingCents
 * @returns {Promise<{ storeCreditCents: number }>}
 */
export async function resolveStoreCreditRedemption(
  customerId,
  requestedCents,
  remainingCents
) {
  if (!customerId || requestedCents <= 0 || remainingCents <= 0) {
    return { storeCreditCents: 0 };
  }

  const balance = await getStoreCreditBalance(customerId);
  const storeCreditCents = Math.min(
    balance,
    requestedCents,
    Math.max(0, remainingCents)
  );

  return { storeCreditCents };
}
