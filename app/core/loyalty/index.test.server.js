// app/core/loyalty/index.test.server.js

import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { expectCalledWith, expectEqual, match } from '#/test/helpers/expect.js';
import { clearAllMocks, fn, mockModule } from '#/test/helpers/mock.js';

await mockModule(
  '#/libs/prisma.server.js',
  (() => {
    const prisma = {
      loyaltyTransaction: {
        findFirst: fn(),
        create: fn(),
        findMany: fn(),
        count: fn(),
      },
      referralCode: {
        findUnique: fn(),
        create: fn(),
      },
      referral: { upsert: fn(), findUnique: fn() },
      order: { findUnique: fn() },
      $transaction: fn((fn) => fn(prisma)),
    };
    return { default: prisma };
  })()
);

await mockModule('#/utils/logger.server.js', {
  default: { info: fn(), warn: fn(), error: fn() },
});

await mockModule('#/core/settings/index.server.js', {
  get: fn().mockResolvedValue(null),
  set: fn(),
});

const { default: prisma } = await import('#/libs/prisma.server.js');
const {
  centsToPoints,
  earnLoyaltyPoints,
  getCustomerLoyaltySummary,
  getLoyaltyBalance,
  listLoyaltyTransactions,
  normalizeReferralCode,
  parseLoyaltySettingsInput,
  pointsToCents,
  redeemLoyaltyPoints,
  resolveLoyaltyRedemption,
  settleReferral,
} = await import('#/core/loyalty/index.server.js');
const { get: settingsGet } = await import('#/core/settings/index.server.js');

beforeEach(() => {
  clearAllMocks();
  settingsGet.mockResolvedValue(null);
});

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
    prisma.loyaltyTransaction.findFirst.mockResolvedValue(null);
    expect(await getLoyaltyBalance('c1')).toBe(0);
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
    prisma.loyaltyTransaction.findFirst.mockResolvedValue({
      balanceAfter: 200,
    });

    const summary = await getCustomerLoyaltySummary('c1');
    expect(summary.balance).toBe(200);
    expect(summary.enabled).toBe(true);
    expect(summary.valueCents).toBe(200);
  });

  it('returns zero value when loyalty is disabled', async () => {
    settingsGet.mockResolvedValue({ enabled: false });
    prisma.loyaltyTransaction.findFirst.mockResolvedValue({
      balanceAfter: 200,
    });

    const summary = await getCustomerLoyaltySummary('c1');
    expect(summary.enabled).toBe(false);
    expect(summary.valueCents).toBe(0);
  });
});

describe('listLoyaltyTransactions', () => {
  it('returns paginated transactions with total', async () => {
    prisma.loyaltyTransaction.findMany.mockResolvedValue([{ id: 'tx1' }]);
    prisma.loyaltyTransaction.count.mockResolvedValue(3);

    const result = await listLoyaltyTransactions('c1', { page: 2, limit: 10 });

    expect(result).toEqual({ transactions: [{ id: 'tx1' }], total: 3 });
    expectCalledWith(
      prisma.loyaltyTransaction.findMany,
      match.objectContaining({
        skip: 10,
        take: 10,
        where: { customerId: 'c1' },
      })
    );
  });
});

describe('earnLoyaltyPoints', () => {
  it('rejects invalid amount', async () => {
    await expect(earnLoyaltyPoints('c1', { points: 0 })).rejects.toThrow(
      'INVALID_LOYALTY_POINTS'
    );
  });
});

describe('redeemLoyaltyPoints', () => {
  it('rejects insufficient balance', async () => {
    prisma.loyaltyTransaction.findFirst.mockResolvedValue({
      balanceAfter: 10,
    });
    await expect(redeemLoyaltyPoints('c1', { points: 50 })).rejects.toThrow(
      'INSUFFICIENT_LOYALTY_POINTS'
    );
  });
});

describe('resolveLoyaltyRedemption', () => {
  it('caps at balance and remaining', async () => {
    prisma.loyaltyTransaction.findFirst.mockResolvedValue({
      balanceAfter: 200,
    });

    const result = await resolveLoyaltyRedemption('c1', 500, 80);
    expect(result.loyaltyPointsCents).toBe(80);
    expect(result.pointsRedeemed).toBe(80);
  });
});

describe('settleReferral', () => {
  it('settles after attributing the referral', async () => {
    prisma.referralCode.findUnique.mockResolvedValue({
      id: 'rc_1',
      customerId: 'cust_referrer',
    });
    prisma.referral.upsert.mockResolvedValue({ id: 'ref_1' });

    await expect(settleReferral('abc', 'cust_new')).resolves.toBe(true);
    expect(prisma.referral.upsert).toHaveBeenCalled();
  });

  it('settles for unknown codes and self-referrals', async () => {
    prisma.referralCode.findUnique.mockResolvedValueOnce(null);
    await expect(settleReferral('NOPE', 'cust_1')).resolves.toBe(true);

    prisma.referralCode.findUnique.mockResolvedValueOnce({
      id: 'rc_1',
      customerId: 'cust_1',
    });
    await expect(settleReferral('MINE', 'cust_1')).resolves.toBe(true);
  });

  it('does not settle on unexpected errors, so tracking retries', async () => {
    prisma.referralCode.findUnique.mockRejectedValueOnce(new Error('db down'));
    await expect(settleReferral('ABC', 'cust_1')).resolves.toBe(false);
  });
});
