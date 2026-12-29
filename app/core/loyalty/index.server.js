// app/core/loyalty/index.server.js
// Loyalty points ledger, redemption, and referral rewards.

import { and, eq, isNull } from 'drizzle-orm';

import logger from '#/utils/logger.server.js';
import db from '#/libs/db/index.server.js';
import { lockRows } from '#/libs/db/lock/index.server.js';
import {
  Customer,
  LoyaltyTransaction,
  Referral,
  ReferralCode,
} from '#/libs/db/schema/index.server.js';
import {
  get as settingsGet,
  set as settingsSet,
} from '#/core/settings/index.server.js';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const DEFAULT_CONFIG = {
  enabled: true,
  pointsPerDollar: 1,
  redemptionRateCents: 100,
  referralBonusPoints: 500,
};

// ---------------------------------------------------------------------------
// Config helpers
// ---------------------------------------------------------------------------

export async function getLoyaltyConfig() {
  const stored = await settingsGet('loyalty');
  return { ...DEFAULT_CONFIG, ...(stored ?? {}) };
}

/**
 * Parse admin/API loyalty settings payload.
 *
 * @param {object} input
 * @returns {object}
 */
export function parseLoyaltySettingsInput(input = {}) {
  const parsed = {};

  if ('enabled' in input) {
    parsed.enabled =
      input.enabled === true ||
      input.enabled === 'on' ||
      input.enabled === 'true';
  }

  if (input.pointsPerDollar !== undefined && input.pointsPerDollar !== null) {
    const pointsPerDollar = parseInt(String(input.pointsPerDollar), 10);
    if (Number.isFinite(pointsPerDollar) && pointsPerDollar >= 0) {
      parsed.pointsPerDollar = pointsPerDollar;
    }
  }

  if (
    input.redemptionRateCents !== undefined &&
    input.redemptionRateCents !== null
  ) {
    const redemptionRateCents = parseInt(String(input.redemptionRateCents), 10);
    if (Number.isFinite(redemptionRateCents) && redemptionRateCents > 0) {
      parsed.redemptionRateCents = redemptionRateCents;
    }
  }

  if (
    input.referralBonusPoints !== undefined &&
    input.referralBonusPoints !== null
  ) {
    const referralBonusPoints = parseInt(String(input.referralBonusPoints), 10);
    if (Number.isFinite(referralBonusPoints) && referralBonusPoints >= 0) {
      parsed.referralBonusPoints = referralBonusPoints;
    }
  }

  return parsed;
}

export async function updateLoyaltySettings(settings) {
  const current = await getLoyaltyConfig();
  await settingsSet('loyalty', { ...current, ...settings });
}

// ---------------------------------------------------------------------------
// Conversion helpers
// ---------------------------------------------------------------------------

export function pointsToCents(points, redemptionRateCents) {
  return Math.floor((points * redemptionRateCents) / 100);
}

export function centsToPoints(cents, pointsPerDollar) {
  return Math.floor((cents / 100) * pointsPerDollar);
}

// ---------------------------------------------------------------------------
// Balance + ledger
// ---------------------------------------------------------------------------

/**
 * @param {import('#/libs/db/client.server.js').DatabaseOrTransaction} client
 * @param {string} customerId
 */
async function findLatestTransaction(client, customerId) {
  return client.query.loyaltyTransaction.findFirst({
    where: { customerId },
    orderBy: { createdAt: 'desc' },
    columns: { balanceAfter: true, createdAt: true },
  });
}

export async function getLoyaltyBalance(customerId) {
  const latest = await findLatestTransaction(db, customerId);
  return latest?.balanceAfter ?? 0;
}

/**
 * Load a customer's loyalty balance and redeemable value.
 *
 * @param {string} [customerId]
 * @returns {Promise<{ config: object, balance: number, enabled: boolean, valueCents: number }>}
 */
export async function getCustomerLoyaltySummary(customerId) {
  const config = await getLoyaltyConfig();
  if (!customerId) {
    return { config, balance: 0, enabled: false, valueCents: 0 };
  }

  const balance = await getLoyaltyBalance(customerId);
  const enabled = config.enabled;
  const valueCents = enabled
    ? pointsToCents(balance, config.redemptionRateCents)
    : 0;

  return { config, balance, enabled, valueCents };
}

/**
 * Add a transaction to a customer's points. Those of one customer are written
 * one after the other (the customer row is locked), since each carries the
 * balance after it.
 *
 * @param {import('#/libs/db/client.server.js').Transaction | undefined} tx
 * @param {string} customerId
 * @param {{ points: number, reason?: string, referenceType?: string, referenceId?: string }} params
 * @returns {Promise<typeof LoyaltyTransaction.$inferSelect>}
 */
async function appendLoyaltyTransaction(tx, customerId, params) {
  if (!tx) {
    return db.transaction((own) =>
      appendLoyaltyTransaction(own, customerId, params)
    );
  }

  const { points, reason, referenceType, referenceId } = params;
  await lockRows(tx, Customer, [customerId]);
  const latest = await findLatestTransaction(tx, customerId);
  const balanceAfter = (latest?.balanceAfter ?? 0) + points;
  if (points < 0 && balanceAfter < 0) {
    throw new Error('INSUFFICIENT_LOYALTY_POINTS');
  }

  const [entry] = await tx
    .insert(LoyaltyTransaction)
    .values({
      customerId,
      points,
      balanceAfter,
      reason: reason ?? null,
      referenceType: referenceType ?? null,
      referenceId: referenceId ?? null,
      // The newest transaction holds the balance: never as old as the last.
      createdAt: new Date(
        Math.max(Date.now(), (latest?.createdAt.getTime() ?? 0) + 1)
      ),
    })
    .returning();
  return entry;
}

/**
 * List loyalty transactions with pagination.
 *
 * @param {string} customerId
 * @param {{ page?: number, limit?: number }} [options]
 * @returns {Promise<{ transactions: object[], total: number }>}
 */
export async function listLoyaltyTransactions(
  customerId,
  { page = 1, limit = 50 } = {}
) {
  const [transactions, total] = await Promise.all([
    db.query.loyaltyTransaction.findMany({
      where: { customerId },
      orderBy: { createdAt: 'desc' },
      offset: (page - 1) * limit,
      limit,
    }),
    db.$count(
      LoyaltyTransaction,
      eq(LoyaltyTransaction.customerId, customerId)
    ),
  ]);

  return { transactions, total };
}

export async function earnLoyaltyPoints(
  customerId,
  { points, reason, referenceType, referenceId },
  tx
) {
  if (!points || points <= 0) {
    throw new Error('INVALID_LOYALTY_POINTS');
  }

  const entry = await appendLoyaltyTransaction(tx, customerId, {
    points,
    reason,
    referenceType,
    referenceId,
  });

  logger.info(
    { customerId, points, balanceAfter: entry.balanceAfter },
    'Loyalty points earned'
  );
  return entry;
}

export async function redeemLoyaltyPoints(
  customerId,
  { points, reason, referenceType, referenceId },
  tx
) {
  if (!points || points <= 0) {
    throw new Error('INVALID_LOYALTY_REDEMPTION');
  }

  const entry = await appendLoyaltyTransaction(tx, customerId, {
    points: -points,
    reason,
    referenceType,
    referenceId,
  });

  logger.info(
    { customerId, points, balanceAfter: entry.balanceAfter },
    'Loyalty points redeemed'
  );
  return entry;
}

// ---------------------------------------------------------------------------
// Checkout redemption
// ---------------------------------------------------------------------------

/**
 * Resolve loyalty discount cents from requested points.
 */
export async function resolveLoyaltyRedemption(
  customerId,
  requestedPointsCents,
  remainingCents
) {
  const config = await getLoyaltyConfig();
  if (!config.enabled || !customerId || requestedPointsCents <= 0) {
    return { loyaltyPointsCents: 0, pointsRedeemed: 0 };
  }

  const balance = await getLoyaltyBalance(customerId);
  const maxCentsFromPoints = pointsToCents(balance, config.redemptionRateCents);
  const loyaltyPointsCents = Math.min(
    requestedPointsCents,
    maxCentsFromPoints,
    Math.max(0, remainingCents)
  );

  const pointsRedeemed =
    loyaltyPointsCents > 0
      ? Math.ceil((loyaltyPointsCents * 100) / config.redemptionRateCents)
      : 0;

  return { loyaltyPointsCents, pointsRedeemed };
}

// ---------------------------------------------------------------------------
// Referrals
// ---------------------------------------------------------------------------

/**
 * Normalize a referral code for lookup and storage.
 *
 * @param {string} code
 * @returns {string}
 */
export function normalizeReferralCode(code) {
  return code.trim().toUpperCase();
}

function generateCodeFromId(customerId) {
  return customerId.slice(-8).toUpperCase();
}

export async function getOrCreateReferralCode(customerId) {
  const existing = await db.query.referralCode.findFirst({
    where: { customerId },
  });
  if (existing) return existing;

  let code = generateCodeFromId(customerId);
  let suffix = 0;
  while (await db.query.referralCode.findFirst({ where: { code } })) {
    suffix += 1;
    code = `${generateCodeFromId(customerId)}${suffix}`;
  }

  const [created] = await db
    .insert(ReferralCode)
    .values({ customerId, code })
    .returning();
  return created;
}

async function getReferralCodeByCode(code) {
  if (!code) return null;
  const ref = await db.query.referralCode.findFirst({
    where: { code: normalizeReferralCode(code) },
    with: { customer: { columns: { id: true, email: true } } },
  });
  return ref ?? null;
}

export async function trackReferral(referralCode, referredCustomerId) {
  const ref = await getReferralCodeByCode(referralCode);
  if (!ref) return null;
  if (ref.customerId === referredCustomerId) {
    throw new Error('SELF_REFERRAL_NOT_ALLOWED');
  }

  await db
    .insert(Referral)
    .values({ referralCodeId: ref.id, referredCustomerId })
    .onConflictDoNothing({ target: Referral.referredCustomerId });
  return db.query.referral.findFirst({ where: { referredCustomerId } });
}

/**
 * Attribute a referral for a signed-in customer without throwing. Returns
 * true once the outcome is final (attributed, unknown code, or self-referral)
 * so the caller can drop the referral cookie, and false when an unexpected
 * error means tracking should be retried on a later request.
 *
 * @param {string} referralCode
 * @param {string} customerId
 * @returns {Promise<boolean>}
 */
export async function settleReferral(referralCode, customerId) {
  try {
    await trackReferral(referralCode, customerId);
    return true;
  } catch (err) {
    if (err.message === 'SELF_REFERRAL_NOT_ALLOWED') return true;
    logger.warn({ err, customerId }, 'Referral tracking failed');
    return false;
  }
}

async function processReferralReward(orderId, customerId) {
  const referral = await db.query.referral.findFirst({
    where: { referredCustomerId: customerId },
    with: { referralCode: true },
  });
  if (!referral || referral.rewardGrantedAt) return;

  const config = await getLoyaltyConfig();
  if (!config.enabled || config.referralBonusPoints <= 0) return;

  const granted = await db.transaction(async (tx) => {
    // Claims the reward: two first orders confirmed at once grant it once.
    const claimed = await tx
      .update(Referral)
      .set({ firstOrderId: orderId, rewardGrantedAt: new Date() })
      .where(
        and(eq(Referral.id, referral.id), isNull(Referral.rewardGrantedAt))
      )
      .returning({ id: Referral.id });
    if (claimed.length === 0) return false;

    await earnLoyaltyPoints(
      referral.referralCode.customerId,
      {
        points: config.referralBonusPoints,
        reason: 'Referral bonus',
        referenceType: 'referral',
        referenceId: referral.id,
      },
      tx
    );
    return true;
  });
  if (!granted) return;

  logger.info(
    { orderId, referrerId: referral.referralCode.customerId },
    'Referral reward granted'
  );
}

async function earnOrderLoyaltyPoints(orderId, customerId, totalCents) {
  const config = await getLoyaltyConfig();
  if (!config.enabled || !customerId) return;

  const points = centsToPoints(totalCents, config.pointsPerDollar);
  if (points <= 0) return;

  await earnLoyaltyPoints(customerId, {
    points,
    reason: 'Order purchase',
    referenceType: 'order',
    referenceId: orderId,
  });
}

// ---------------------------------------------------------------------------
// Event subscribers
// ---------------------------------------------------------------------------

/**
 * Register loyalty event subscribers.
 * @param {{ on: Function }} bus
 */
export function registerLoyaltySubscribers({ on }) {
  on('order.confirmed', async ({ orderId }) => {
    const order = await db.query.order.findFirst({
      where: { id: orderId },
      columns: { id: true, customerId: true, totalCents: true },
    });
    if (!order?.customerId) return;

    try {
      await earnOrderLoyaltyPoints(
        order.id,
        order.customerId,
        order.totalCents
      );
      await processReferralReward(order.id, order.customerId);
    } catch (err) {
      logger.error({ err, orderId }, 'Loyalty earn on order.confirmed failed');
    }
  });
}
