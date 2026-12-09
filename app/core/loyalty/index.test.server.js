// app/core/loyalty/index.test.server.js

import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { LoyaltyTransaction } from '#/libs/db/schema/index.server.js';

import { db, resetDatabase } from '#/test/helpers/db.js';
import { expectEqual, match } from '#/test/helpers/expect.js';
import { clearAllMocks, fn, mockModule } from '#/test/helpers/mock.js';
import { insertCustomer, insertOrder, insertRow } from '#/test/helpers/rows.js';

await mockModule('#/utils/logger.server.js', {
  default: { info: fn(), warn: fn(), error: fn() },
});

await mockModule('#/core/settings/index.server.js', {
  get: fn().mockResolvedValue(null),
  set: fn(),
});

const {
  centsToPoints,
  earnLoyaltyPoints,
  getCustomerLoyaltySummary,
  getOrCreateReferralCode,
  getLoyaltyBalance,
  listLoyaltyTransactions,
  normalizeReferralCode,
  parseLoyaltySettingsInput,
  pointsToCents,
  redeemLoyaltyPoints,
  registerLoyaltySubscribers,
  resolveLoyaltyRedemption,
  settleReferral,
} = await import('#/core/loyalty/index.server.js');
const { get: settingsGet } = await import('#/core/settings/index.server.js');

/** @type {string} */
let customerId;

beforeEach(async () => {
  await resetDatabase();
  clearAllMocks();
  settingsGet.mockResolvedValue(null);
  customerId = (await insertCustomer()).id;
});

/**
 * @param {number} balanceAfter
 * @param {Date} [createdAt]
 */
function insertBalance(balanceAfter, createdAt = new Date()) {
  return insertRow(LoyaltyTransaction, {
    customerId,
    points: balanceAfter,
    balanceAfter,
    createdAt,
  });
}

describe('parseLoyaltySettingsInput', () => {
  it('parses admin form values', () => {
    expect(
      parseLoyaltySettingsInput({
        enabled: 'on',
        pointsPerDollar: '2',
        redemptionRateCents: '150',
        referralBonusPoints: '250',
      })
    ).toEqual({
      enabled: true,
      pointsPerDollar: 2,
      redemptionRateCents: 150,
      referralBonusPoints: 250,
    });
  });

  it('treats unchecked enabled as false', () => {
    expect(parseLoyaltySettingsInput({ enabled: null }).enabled).toBe(false);
  });

  it('ignores invalid numeric fields', () => {
    expect(parseLoyaltySettingsInput({ redemptionRateCents: '0' })).toEqual({});
  });
});

describe('normalizeReferralCode', () => {
  it('trims and uppercases referral codes', () => {
    expect(normalizeReferralCode(' abc123 ')).toBe('ABC123');
  });
});

describe('loyalty conversions', () => {
  it('pointsToCents converts using redemption rate', () => {
    expect(pointsToCents(100, 100)).toBe(100);
    expect(pointsToCents(50, 100)).toBe(50);
  });

  it('centsToPoints converts using points per dollar', () => {
    expect(centsToPoints(1000, 1)).toBe(10);
    expect(centsToPoints(5000, 2)).toBe(100);
  });
});

describe('getLoyaltyBalance', () => {
  it('returns 0 when no transactions', async () => {
    expect(await getLoyaltyBalance(customerId)).toBe(0);
  });

  it('returns the latest balance', async () => {
    await insertBalance(30, new Date('2026-01-02'));
    await insertBalance(10, new Date('2026-01-01'));
    expect(await getLoyaltyBalance(customerId)).toBe(30);
  });
});

describe('getCustomerLoyaltySummary', () => {
  it('returns zeroed summary without a customer id', async () => {
    const summary = await getCustomerLoyaltySummary();
    expectEqual(summary, {
      config: match.objectContaining({ enabled: true }),
      balance: 0,
      enabled: false,
      valueCents: 0,
    });
  });

  it('computes redeemable value when enabled', async () => {
    await insertBalance(200);

    const summary = await getCustomerLoyaltySummary(customerId);
    expect(summary.balance).toBe(200);
    expect(summary.enabled).toBe(true);
    expect(summary.valueCents).toBe(200);
  });

  it('returns zero value when loyalty is disabled', async () => {
    settingsGet.mockResolvedValue({ enabled: false });
    await insertBalance(200);

    const summary = await getCustomerLoyaltySummary(customerId);
    expect(summary.enabled).toBe(false);
    expect(summary.valueCents).toBe(0);
  });
});

describe('listLoyaltyTransactions', () => {
  it('returns paginated transactions, newest first, with total', async () => {
    for (let day = 1; day <= 3; day += 1) {
      await insertBalance(day * 10, new Date(`2026-01-0${day}`));
    }

    const result = await listLoyaltyTransactions(customerId, {
      page: 2,
      limit: 1,
    });

    expect(result.total).toBe(3);
    expect(result.transactions.map((tx) => tx.balanceAfter)).toEqual([20]);
  });
});

describe('earnLoyaltyPoints / redeemLoyaltyPoints', () => {
  it('rejects invalid amount', async () => {
    await expect(earnLoyaltyPoints(customerId, { points: 0 })).rejects.toThrow(
      'INVALID_LOYALTY_POINTS'
    );
  });

  it('appends to the running balance', async () => {
    await earnLoyaltyPoints(customerId, { points: 50, reason: 'Order' });
    const entry = await redeemLoyaltyPoints(customerId, { points: 20 });

    expect(entry).toMatchObject({ points: -20, balanceAfter: 30 });
  });

  it('rejects insufficient balance', async () => {
    await insertBalance(10);
    await expect(
      redeemLoyaltyPoints(customerId, { points: 50 })
    ).rejects.toThrow('INSUFFICIENT_LOYALTY_POINTS');
  });
});

describe('resolveLoyaltyRedemption', () => {
  it('caps at balance and remaining', async () => {
    await insertBalance(200);

    const result = await resolveLoyaltyRedemption(customerId, 500, 80);
    expect(result.loyaltyPointsCents).toBe(80);
    expect(result.pointsRedeemed).toBe(80);
  });
});

describe('referrals', () => {
  it('getOrCreateReferralCode creates one code per customer', async () => {
    const code = await getOrCreateReferralCode(customerId);

    expect(code.code).toBe(customerId.slice(-8).toUpperCase());
    expect((await getOrCreateReferralCode(customerId)).id).toBe(code.id);
  });

  it('settles after attributing the referral, once', async () => {
    const { code } = await getOrCreateReferralCode(customerId);
    const referred = await insertCustomer();

    await expect(settleReferral(code.toLowerCase(), referred.id)).resolves.toBe(
      true
    );
    await expect(settleReferral(code, referred.id)).resolves.toBe(true);

    expect(await db.query.referral.findMany()).toMatchObject([
      { referredCustomerId: referred.id },
    ]);
  });

  it('settles for unknown codes and self-referrals', async () => {
    const { code } = await getOrCreateReferralCode(customerId);

    await expect(settleReferral('NOPE', customerId)).resolves.toBe(true);
    await expect(settleReferral(code, customerId)).resolves.toBe(true);
    expect(await db.query.referral.findMany()).toEqual([]);
  });

  it('does not settle on unexpected errors, so tracking retries', async () => {
    const { code } = await getOrCreateReferralCode(customerId);

    // No such customer: the referral row violates its foreign key.
    await expect(settleReferral(code, 'missing-customer')).resolves.toBe(false);
  });
});

describe('registerLoyaltySubscribers', () => {
  it('earns points for confirmed orders and rewards the referrer', async () => {
    /** @type {Record<string, Function>} */
    const handlers = {};
    registerLoyaltySubscribers({
      on: (event, handler) => {
        handlers[event] = handler;
      },
    });
    const { code } = await getOrCreateReferralCode(customerId);
    const buyer = await insertCustomer();
    await settleReferral(code, buyer.id);
    const order = await insertOrder({
      customerId: buyer.id,
      totalCents: 2500,
    });

    await handlers['order.confirmed']({ orderId: order.id });

    expect(await getLoyaltyBalance(buyer.id)).toBe(25);
    expect(await getLoyaltyBalance(customerId)).toBe(500);
    const [referral] = await db.query.referral.findMany();
    expect(referral.firstOrderId).toBe(order.id);
    expect(referral.rewardGrantedAt).toBeInstanceOf(Date);
  });
});
