// app/core/gift-cards/index.server.js
// Gift card issuance and checkout redemption.

import { randomBytes } from 'crypto';

import { eq, sql } from 'drizzle-orm';

import logger from '#/utils/logger.server.js';
import { countWhere } from '#/libs/db/count/index.server.js';
import { containsFilter } from '#/libs/db/filters/index.server.js';
import db from '#/libs/db/index.server.js';
import { lockRows } from '#/libs/db/lock/index.server.js';
import { GiftCard, GiftCardRedemption } from '#/libs/db/schema/index.server.js';
import { isCentsAtCurrencyPrecision } from '#/core/currency/format.js';
import { isValidCurrencyCode } from '#/core/settings/index.server.js';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const GIFT_CARD_LIST_WITH = /** @type {const} */ ({
  customer: { columns: { id: true, email: true, name: true } },
});

// ---------------------------------------------------------------------------
// Code helpers
// ---------------------------------------------------------------------------

/**
 * Normalize a gift card code for lookup and storage.
 *
 * @param {string} code
 * @returns {string}
 */
export function normalizeGiftCardCode(code) {
  return code.trim().toUpperCase();
}

export function generateGiftCardCode() {
  return randomBytes(6).toString('hex').toUpperCase();
}

/**
 * Build a relational-query where clause for gift card list search.
 *
 * @param {string} [q]
 * @returns {object}
 */
export function buildGiftCardSearchWhere(q) {
  const query = q?.trim();
  if (!query) return {};

  return { code: containsFilter(normalizeGiftCardCode(query)) };
}

/**
 * Parse admin/API issue payload into normalized gift card fields.
 *
 * @param {object} input
 * @returns {{ code: string|null, balanceCents: number, currency: string, customerId: string|null, expiresAt: Date|null }}
 */
export function parseIssueGiftCardInput(input = {}) {
  const rawCode = input.code?.toString().trim();
  const code = rawCode ? normalizeGiftCardCode(rawCode) : null;

  const balanceCents =
    typeof input.balanceCents === 'number'
      ? input.balanceCents
      : parseInt(String(input.balanceCents ?? '0'), 10);

  const currency = input.currency?.toString().trim().toUpperCase() || 'USD';

  const customerId = input.customerId?.toString().trim() || null;

  let expiresAt = null;
  if (input.expiresAt) {
    const parsed =
      input.expiresAt instanceof Date
        ? input.expiresAt
        : new Date(input.expiresAt);
    if (!Number.isNaN(parsed.getTime())) {
      expiresAt = parsed;
    }
  }

  return { code, balanceCents, currency, customerId, expiresAt };
}

/**
 * Validation message for parsed issue input, or null when it is valid.
 * Zero-decimal currencies need whole units (JPY balances in multiples of 100).
 *
 * @param {ReturnType<typeof parseIssueGiftCardInput>} input
 * @returns {string|null}
 */
export function getIssueGiftCardInputError(input) {
  if (!input.balanceCents || input.balanceCents <= 0) {
    return 'Balance must be greater than zero.';
  }
  if (!isValidCurrencyCode(input.currency)) {
    return 'Currency must be a 3-letter ISO 4217 code.';
  }
  if (!isCentsAtCurrencyPrecision(input.balanceCents, input.currency)) {
    return `Balance must be a whole amount in ${input.currency}.`;
  }
  return null;
}

/**
 * @param {object|null|undefined} giftCard
 * @param {{ currency?: string, minBalanceCents?: number }} [options]
 * @returns {boolean}
 */
function isActiveGiftCard(giftCard, { currency, minBalanceCents = 1 } = {}) {
  if (!giftCard || giftCard.status !== 'active') return false;
  if (giftCard.expiresAt && giftCard.expiresAt <= new Date()) return false;
  if (currency && giftCard.currency !== currency) return false;
  if (giftCard.balanceCents < minBalanceCents) return false;
  return true;
}

// ---------------------------------------------------------------------------
// Lookup and issuance
// ---------------------------------------------------------------------------

/**
 * Look up an active gift card by code.
 * @param {string} code
 * @param {string} [currency]
 */
export async function getGiftCardByCode(code, currency) {
  const giftCard = await db.query.giftCard.findFirst({
    where: { code: normalizeGiftCardCode(code) },
  });
  if (!isActiveGiftCard(giftCard, { currency })) return null;
  return giftCard;
}

/**
 * Issue a new gift card.
 */
export async function issueGiftCard({
  code,
  balanceCents,
  currency = 'USD',
  customerId,
  expiresAt,
}) {
  const parsed = parseIssueGiftCardInput({
    code,
    balanceCents,
    currency,
    customerId,
    expiresAt,
  });

  if (getIssueGiftCardInputError(parsed)) {
    throw new Error('INVALID_GIFT_CARD_AMOUNT');
  }

  const normalizedCode = parsed.code ?? generateGiftCardCode();
  const existing = await db.query.giftCard.findFirst({
    where: { code: normalizedCode },
  });
  if (existing) {
    throw Object.assign(
      new Error('A gift card with that code already exists.'),
      {
        code: 'GIFT_CARD_CODE_EXISTS',
      }
    );
  }

  const [giftCard] = await db
    .insert(GiftCard)
    .values({
      code: normalizedCode,
      initialBalanceCents: parsed.balanceCents,
      balanceCents: parsed.balanceCents,
      currency: parsed.currency,
      customerId: parsed.customerId,
      expiresAt: parsed.expiresAt,
      status: 'active',
    })
    .returning();

  logger.info(
    { giftCardId: giftCard.id, code: giftCard.code },
    'Gift card issued'
  );
  return giftCard;
}

/**
 * List gift cards with optional search and pagination.
 *
 * @param {{ page?: number, limit?: number, q?: string }} [options]
 * @returns {Promise<{ giftCards: object[], total: number }>}
 */
export async function listGiftCards({ page = 1, limit = 50, q } = {}) {
  const where = buildGiftCardSearchWhere(q);
  const [giftCards, total] = await Promise.all([
    db.query.giftCard.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      offset: (page - 1) * limit,
      limit,
      with: GIFT_CARD_LIST_WITH,
    }),
    countWhere('giftCard', where),
  ]);

  return { giftCards, total };
}

// ---------------------------------------------------------------------------
// Checkout redemption
// ---------------------------------------------------------------------------

/**
 * Compute redeemable amount for checkout.
 */
export async function resolveGiftCardRedemption(code, currency, maxCents) {
  const giftCard = await getGiftCardByCode(code, currency);
  if (!giftCard) {
    throw new Error('GIFT_CARD_INVALID');
  }
  return {
    giftCard,
    amountCents: Math.min(giftCard.balanceCents, Math.max(0, maxCents)),
  };
}

/**
 * Redeem gift card balance against an order. Redemptions of one card run one
 * after the other.
 * @param {string} giftCardId
 * @param {{ amountCents: number, orderId?: string }} params
 * @param {import('#/libs/db/client.server.js').Transaction} [tx]
 */
export async function redeemGiftCard(giftCardId, { amountCents, orderId }, tx) {
  if (!amountCents || amountCents <= 0) {
    throw new Error('INVALID_GIFT_CARD_REDEMPTION');
  }

  if (!tx) {
    return db.transaction((own) =>
      redeemGiftCard(giftCardId, { amountCents, orderId }, own)
    );
  }

  await lockRows(tx, GiftCard, [giftCardId]);
  const giftCard = await tx.query.giftCard.findFirst({
    where: { id: giftCardId },
  });

  if (!isActiveGiftCard(giftCard, { minBalanceCents: amountCents })) {
    throw new Error(
      giftCard?.balanceCents != null && giftCard.balanceCents < amountCents
        ? 'GIFT_CARD_INSUFFICIENT_BALANCE'
        : 'GIFT_CARD_INVALID'
    );
  }

  const balanceAfter = giftCard.balanceCents - amountCents;
  const [updated] = await tx
    .update(GiftCard)
    .set({
      balanceCents: balanceAfter,
      status: balanceAfter === 0 ? 'redeemed' : 'active',
    })
    .where(eq(GiftCard.id, giftCardId))
    .returning();

  await tx.insert(GiftCardRedemption).values({
    giftCardId,
    orderId: orderId ?? null,
    amountCents,
  });

  return updated;
}

/**
 * Give back what an order redeemed from a gift card: the reverse of
 * `redeemGiftCard`, recorded as a negative redemption.
 *
 * @param {string} giftCardId
 * @param {{ amountCents: number, orderId: string }} params
 * @param {import('#/libs/db/client.server.js').Transaction} tx
 */
export async function returnGiftCardRedemption(
  giftCardId,
  { amountCents, orderId },
  tx
) {
  await tx
    .update(GiftCard)
    .set({
      balanceCents: sql`${GiftCard.balanceCents} + ${amountCents}`,
      status: sql`CASE WHEN ${GiftCard.status} = 'redeemed' THEN 'active' ELSE ${GiftCard.status} END`,
    })
    .where(eq(GiftCard.id, giftCardId));

  await tx
    .insert(GiftCardRedemption)
    .values({ giftCardId, orderId, amountCents: -amountCents });
}
