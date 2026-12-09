// app/core/discounts/index.test.server.js

import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import {
  DB_RECORD_NOT_FOUND,
  DB_UNIQUE_VIOLATION,
  databaseErrorCode,
} from '#/libs/db/errors/index.server.js';
import { Discount } from '#/libs/db/schema/index.server.js';

import { db, resetDatabase } from '#/test/helpers/db.js';
import { insertOrder, insertRow } from '#/test/helpers/rows.js';

const {
  validateDiscount,
  getDiscount,
  createDiscount,
  updateDiscount,
  deleteDiscount,
  listDiscounts,
  parseDiscountFormData,
  toggleDiscountActive,
  applyStackingRules,
  calculateDiscountAmount,
  isDiscountActive,
  persistOrderDiscounts,
  resolvePromotions,
} = await import('#/core/discounts/index.server.js');

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeDiscount(overrides = {}) {
  return {
    id: 'disc_1',
    code: 'SAVE10',
    type: 'percent',
    value: 10,
    minSubtotalCents: null,
    minQuantity: null,
    maxUsesCount: null,
    usedCount: 0,
    currency: null,
    startsAt: null,
    expiresAt: null,
    automatic: false,
    stackable: false,
    priority: 0,
    customerGroupId: null,
    rulesJson: null,
    active: true,
    ...overrides,
  };
}

/**
 * Insert a discount (`makeDiscount` defaults; codes must be unique).
 *
 * @param {object} [overrides]
 */
function insertDiscount(overrides = {}) {
  const { id: _id, ...values } = makeDiscount(overrides);
  return insertRow(Discount, values);
}

beforeEach(resetDatabase);

// ---------------------------------------------------------------------------
// validateDiscount — does not count a use
// ---------------------------------------------------------------------------

describe('validateDiscount', () => {
  it('throws when discount.active is false', async () => {
    await insertDiscount({ active: false });

    await expect(
      validateDiscount('SAVE10', { subtotalCents: 1000, currency: 'USD' })
    ).rejects.toThrow('DISCOUNT_INACTIVE');
  });

  it('throws when expiresAt is in the past', async () => {
    const pastDate = new Date(Date.now() - 1000);
    await insertDiscount({ expiresAt: pastDate });

    await expect(
      validateDiscount('SAVE10', { subtotalCents: 1000, currency: 'USD' })
    ).rejects.toThrow('DISCOUNT_EXPIRED');
  });

  it('throws when usedCount equals maxUsesCount', async () => {
    await insertDiscount({ maxUsesCount: 5, usedCount: 5 });

    await expect(
      validateDiscount('SAVE10', { subtotalCents: 1000, currency: 'USD' })
    ).rejects.toThrow('DISCOUNT_MAX_USES_REACHED');
  });

  it('throws when subtotalCents is below minSubtotalCents', async () => {
    await insertDiscount({ minSubtotalCents: 5000 });

    await expect(
      validateDiscount('SAVE10', { subtotalCents: 4999, currency: 'USD' })
    ).rejects.toThrow('DISCOUNT_MIN_SUBTOTAL_NOT_MET');
  });

  it('throws when discount currency does not match params currency', async () => {
    await insertDiscount({ currency: 'EUR' });

    await expect(
      validateDiscount('SAVE10', { subtotalCents: 1000, currency: 'USD' })
    ).rejects.toThrow('DISCOUNT_CURRENCY_MISMATCH');
  });

  it('calculates correct discountCents for percent type', async () => {
    await insertDiscount({ type: 'percent', value: 20 });

    const result = await validateDiscount('SAVE10', {
      subtotalCents: 1000,
      currency: 'USD',
    });

    expect(result.discountCents).toBe(200);
  });

  it('caps fixed discount at subtotalCents', async () => {
    await insertDiscount({ code: 'FLAT50', type: 'fixed', value: 5000 });

    const result = await validateDiscount('FLAT50', {
      subtotalCents: 2000,
      currency: 'USD',
    });

    expect(result.discountCents).toBe(2000);
  });

  it('does not count a use', async () => {
    await insertDiscount({ type: 'percent', value: 15 });

    await validateDiscount('SAVE10', { subtotalCents: 2000, currency: 'USD' });

    expect((await getDiscount('SAVE10'))?.usedCount).toBe(0);
  });

  it('finds the code case-insensitively on Postgres and exactly on SQLite', async () => {
    await insertDiscount();

    await expect(
      validateDiscount('SAVE10', { subtotalCents: 2000, currency: 'USD' })
    ).resolves.toMatchObject({ code: 'SAVE10' });
    await expect(
      validateDiscount('NOPE', { subtotalCents: 2000, currency: 'USD' })
    ).rejects.toThrow('DISCOUNT_NOT_FOUND');
  });

  it('returns discount record with discountCents', async () => {
    await insertDiscount({ type: 'percent', value: 15 });

    const result = await validateDiscount('SAVE10', {
      subtotalCents: 2000,
      currency: 'USD',
    });

    expect(result.discountCents).toBe(300); // 15% of 2000
    expect(result.code).toBe('SAVE10');
  });
});

// ---------------------------------------------------------------------------
// getDiscount
// ---------------------------------------------------------------------------

describe('getDiscount', () => {
  it('returns null when discount is not found', async () => {
    expect(await getDiscount('NOPE')).toBeNull();
  });

  it('finds the discount by code or by id', async () => {
    const discount = await insertDiscount();

    expect(await getDiscount('SAVE10')).toEqual(discount);
    expect(await getDiscount(discount.id)).toEqual(discount);
  });
});

// ---------------------------------------------------------------------------
// CRUD
// ---------------------------------------------------------------------------

describe('createDiscount / updateDiscount / deleteDiscount', () => {
  it('creates, updates and deletes a discount', async () => {
    const created = await createDiscount({
      code: 'NEW20',
      type: 'percent',
      value: 20,
      active: true,
    });
    expect(created).toMatchObject({ code: 'NEW20', value: 20, usedCount: 0 });

    const updated = await updateDiscount(created.id, { active: false });
    expect(updated.active).toBe(false);

    await deleteDiscount(created.id);
    expect(await db.$count(Discount)).toBe(0);
  });

  it('rejects duplicate codes with a unique violation', async () => {
    await insertDiscount();

    const error = await createDiscount({
      code: 'SAVE10',
      type: 'percent',
      value: 5,
    }).catch((err) => err);

    expect(databaseErrorCode(error)).toBe(DB_UNIQUE_VIOLATION);
  });

  it('fails to update or delete a missing discount', async () => {
    await expect(
      updateDiscount('missing', { active: false })
    ).rejects.toMatchObject({ code: DB_RECORD_NOT_FOUND });
    await expect(deleteDiscount('missing')).rejects.toMatchObject({
      code: DB_RECORD_NOT_FOUND,
    });
  });
});

// ---------------------------------------------------------------------------
// listDiscounts
// ---------------------------------------------------------------------------

describe('listDiscounts', () => {
  beforeEach(async () => {
    await insertDiscount({ code: 'SAVE10', createdAt: new Date('2026-01-01') });
    await insertDiscount({
      code: 'SAVE20',
      active: false,
      createdAt: new Date('2026-01-02'),
    });
    await insertDiscount({
      code: 'WELCOME',
      createdAt: new Date('2026-01-03'),
    });
  });

  /** @param {Awaited<ReturnType<typeof listDiscounts>>} result */
  const codes = (result) => result.discounts.map((d) => d.code);

  it('returns discounts by code with the total', async () => {
    const result = await listDiscounts();

    expect(codes(result)).toEqual(['SAVE10', 'SAVE20', 'WELCOME']);
    expect(result.total).toBe(3);
  });

  it('filters by active and by code', async () => {
    expect(codes(await listDiscounts({ active: true }))).toEqual([
      'SAVE10',
      'WELCOME',
    ]);
    const search = await listDiscounts({ q: 'save' });
    expect(codes(search)).toEqual(['SAVE10', 'SAVE20']);
    expect(search.total).toBe(2);
  });

  it('applies pagination and custom orderBy', async () => {
    const result = await listDiscounts({
      page: 2,
      limit: 1,
      orderBy: { createdAt: 'desc' },
    });

    expect(codes(result)).toEqual(['SAVE20']);
    expect(result.total).toBe(3);
  });
});

describe('parseDiscountFormData', () => {
  it('normalizes percent discount fields', () => {
    const formData = new FormData();
    formData.set('code', ' save10 ');
    formData.set('type', 'percent');
    formData.set('value', '15');

    expect(parseDiscountFormData(formData, { active: true })).toEqual({
      data: {
        code: 'SAVE10',
        type: 'percent',
        value: 15,
        minSubtotalCents: null,
        maxUsesCount: null,
        currency: null,
        expiresAt: null,
        active: true,
      },
    });
  });

  it('requires currency for fixed discounts', () => {
    const formData = new FormData();
    formData.set('code', 'FIXED5');
    formData.set('type', 'fixed');
    formData.set('value', '500');

    expect(parseDiscountFormData(formData)).toEqual({
      error: 'Currency is required for fixed discounts.',
    });
  });

  it('uppercases the currency of fixed discounts', () => {
    const formData = new FormData();
    formData.set('code', 'FIXED5');
    formData.set('type', 'fixed');
    formData.set('value', '500');
    formData.set('currency', ' usd ');

    expect(parseDiscountFormData(formData).data.currency).toBe('USD');
  });

  it('rejects fixed values below the currency precision', () => {
    const formData = new FormData();
    formData.set('code', 'YEN');
    formData.set('type', 'fixed');
    formData.set('value', '150');
    formData.set('currency', 'JPY');

    expect(parseDiscountFormData(formData)).toEqual({
      error: 'Value must be a whole amount in JPY.',
    });

    formData.set('value', '50000');
    expect(parseDiscountFormData(formData).data.value).toBe(50000);
  });
});

describe('toggleDiscountActive', () => {
  it('flips the active flag', async () => {
    const discount = await insertDiscount({ active: true });

    const result = await toggleDiscountActive(discount.id);

    expect(result.active).toBe(false);
    expect((await toggleDiscountActive(discount.id)).active).toBe(true);
  });

  it('throws when discount is missing', async () => {
    await expect(toggleDiscountActive('missing')).rejects.toMatchObject({
      code: 'DISCOUNT_NOT_FOUND',
    });
  });
});

// --- promotions (formerly promotions.test.server.js) ---

describe('isDiscountActive', () => {
  it('returns false when discount is inactive', () => {
    expect(isDiscountActive(makeDiscount({ active: false }))).toBe(false);
  });

  it('returns false when discount has not started', () => {
    const future = new Date(Date.now() + 60_000);
    expect(isDiscountActive(makeDiscount({ startsAt: future }))).toBe(false);
  });

  it('returns true for a valid active discount', () => {
    expect(isDiscountActive(makeDiscount())).toBe(true);
  });
});

describe('calculateDiscountAmount', () => {
  it('calculates percent discount', () => {
    const result = calculateDiscountAmount(
      makeDiscount({ type: 'percent', value: 20 }),
      1000
    );
    expect(result.discountCents).toBe(200);
    expect(result.freeShipping).toBe(false);
  });

  it('returns freeShipping for free_shipping type', () => {
    const result = calculateDiscountAmount(
      makeDiscount({ type: 'free_shipping', value: 0 }),
      1000
    );
    expect(result.freeShipping).toBe(true);
  });

  it('calculates BOGO discount on cheapest line', () => {
    const lines = [
      { priceCentsSnapshot: 1000, quantity: 1 },
      { priceCentsSnapshot: 500, quantity: 2 },
    ];
    const result = calculateDiscountAmount(
      makeDiscount({
        type: 'bogo',
        rulesJson: JSON.stringify({
          buyQuantity: 1,
          getQuantity: 1,
          getDiscountPercent: 100,
        }),
      }),
      2000,
      lines
    );
    expect(result.discountCents).toBe(500);
  });
});

describe('applyStackingRules', () => {
  it('picks best non-stackable discount only', () => {
    const candidates = [
      {
        discountId: 'a',
        code: 'A',
        type: 'percent',
        value: 10,
        discountCents: 100,
        stackable: false,
        priority: 0,
      },
      {
        discountId: 'b',
        code: 'B',
        type: 'fixed',
        value: 200,
        discountCents: 200,
        stackable: false,
        priority: 0,
      },
    ];

    const result = applyStackingRules(candidates, 1000);
    expect(result.discountCents).toBe(200);
    expect(result.applied).toHaveLength(1);
    expect(result.applied[0].code).toBe('B');
  });

  it('accumulates stackable discounts by priority', () => {
    const candidates = [
      {
        discountId: 'a',
        code: 'A',
        type: 'fixed',
        value: 100,
        discountCents: 100,
        stackable: true,
        priority: 1,
        freeShipping: false,
      },
      {
        discountId: 'b',
        code: 'B',
        type: 'fixed',
        value: 50,
        discountCents: 50,
        stackable: true,
        priority: 2,
        freeShipping: false,
      },
    ];

    const result = applyStackingRules(candidates, 1000);
    expect(result.discountCents).toBe(150);
    expect(result.applied).toHaveLength(2);
  });
});

describe('resolvePromotions', () => {
  it('combines automatic and coupon discounts', async () => {
    await insertDiscount({
      code: 'AUTO10',
      automatic: true,
      type: 'percent',
      value: 10,
      stackable: true,
    });
    await insertDiscount({
      code: 'EXTRA5',
      type: 'fixed',
      value: 50,
      stackable: true,
    });
    await insertDiscount({ code: 'UNUSED', type: 'fixed', value: 70 });

    const cart = {
      currency: 'USD',
      lines: [{ priceCentsSnapshot: 1000, quantity: 2 }],
    };

    const result = await resolvePromotions({ cart, couponCode: 'extra5' });

    expect(result.discountCents).toBe(250);
    expect(result.applied.map((a) => a.code).sort()).toEqual([
      'AUTO10',
      'EXTRA5',
    ]);
  });

  it('applies automatic free shipping', async () => {
    await insertDiscount({
      code: 'FREESHIP',
      automatic: true,
      type: 'free_shipping',
      value: 0,
    });

    const result = await resolvePromotions({
      cart: {
        currency: 'USD',
        lines: [{ priceCentsSnapshot: 500, quantity: 1 }],
      },
    });

    expect(result.freeShipping).toBe(true);
  });
});

describe('discount engine edge cases', () => {
  const cartOf = (lines, currency = 'USD') => ({ currency, lines });
  const one = [{ priceCentsSnapshot: 1000, quantity: 1 }];

  /** Resolve with these automatic discounts (no codes). */
  async function resolveAutomatic(discounts, params = {}) {
    for (const discount of discounts) await insertDiscount(discount);
    return resolvePromotions({ cart: cartOf(one), ...params });
  }

  it('skips discounts whose constraints fail', async () => {
    const result = await resolveAutomatic(
      [
        { code: 'Q', automatic: true, minQuantity: 5 },
        { code: 'S', automatic: true, minSubtotalCents: 5000 },
        { code: 'C', automatic: true, currency: 'EUR' },
        { code: 'G', automatic: true, customerGroupId: 'vip' },
        { code: 'OFF', automatic: true, active: false },
      ],
      { customerGroupId: 'wholesale' }
    );

    expect(result).toEqual({
      applied: [],
      discountCents: 0,
      freeShipping: false,
      primaryCode: null,
    });
  });

  it('applies a group discount to its group and to shoppers without one', async () => {
    await insertDiscount({
      code: 'G',
      automatic: true,
      customerGroupId: 'vip',
    });
    expect(
      (await resolveAutomatic([], { customerGroupId: 'vip' })).discountCents
    ).toBe(100);
    expect((await resolveAutomatic([])).discountCents).toBe(100);
  });

  it('counts an automatic discount also entered as a coupon once', async () => {
    await insertDiscount({ code: 'SAVE10', automatic: true });

    const result = await resolvePromotions({
      cart: cartOf(one),
      couponCodes: ['save10'],
    });

    expect(result.applied).toHaveLength(1);
    expect(result.primaryCode).toBe('SAVE10');
  });

  it('skips discounts worth nothing and works without a cart', async () => {
    const result = await resolveAutomatic([
      { code: 'ZERO', automatic: true, value: 0 },
    ]);
    expect(result.applied).toEqual([]);

    expect(await resolvePromotions({ cart: null })).toMatchObject({
      discountCents: 0,
    });
  });

  it('orders stackable automatic discounts by priority', async () => {
    const result = await resolveAutomatic([
      { code: 'LOW', automatic: true, stackable: true, priority: 1 },
      { code: 'HIGH', automatic: true, stackable: true, priority: 5 },
    ]);

    expect(result.applied.map((a) => a.code)).toEqual(['HIGH', 'LOW']);
    expect(result.primaryCode).toBe('HIGH');
  });

  it('BOGO uses default rules, ignores bad JSON and needs a full set', () => {
    const lines = [{ priceCentsSnapshot: 300, quantity: 3 }];
    expect(
      calculateDiscountAmount(makeDiscount({ type: 'bogo' }), 900, lines)
    ).toEqual({ discountCents: 300, freeShipping: false });
    expect(
      calculateDiscountAmount(
        makeDiscount({ type: 'bogo', rulesJson: '{nope' }),
        900,
        lines
      ).discountCents
    ).toBe(300);
    expect(
      calculateDiscountAmount(makeDiscount({ type: 'bogo' }), 300, [
        { priceCentsSnapshot: 300, quantity: 2 },
      ])
    ).toEqual({ discountCents: 0, freeShipping: false });
    expect(
      calculateDiscountAmount(
        makeDiscount({
          type: 'bogo',
          rulesJson: JSON.stringify({ buyQuantity: 0, getQuantity: 0 }),
        }),
        0,
        []
      )
    ).toEqual({ discountCents: 0, freeShipping: false });
  });

  it('applyStackingRules handles no candidates, free shipping and an exhausted subtotal', () => {
    expect(applyStackingRules([], 1000)).toEqual({
      applied: [],
      discountCents: 0,
      freeShipping: false,
    });

    const result = applyStackingRules(
      [
        { discountId: 'best', discountCents: 1000, freeShipping: true },
        { discountId: 'worse', discountCents: 1000, stackable: false },
        { discountId: 'none-left', discountCents: 50, stackable: true },
        {
          discountId: 'ship',
          discountCents: 0,
          freeShipping: true,
          stackable: true,
        },
      ],
      1000
    );

    expect(result.applied.map((a) => a.discountId)).toEqual(['best', 'ship']);
    expect(result.discountCents).toBe(1000);
    expect(result.freeShipping).toBe(true);
  });

  it('persistOrderDiscounts records each discount and counts its use', async () => {
    const order = await insertOrder();
    const d1 = await insertDiscount({ code: 'SAVE10', usedCount: 2 });
    const d2 = await insertDiscount({ code: 'FIXED', type: 'fixed' });

    await db.transaction((tx) =>
      persistOrderDiscounts(
        order.id,
        [
          {
            discountId: d1.id,
            code: 'SAVE10',
            type: 'percent',
            value: 10,
            discountCents: 100,
          },
          { discountId: d2.id, type: 'fixed', value: 50, discountCents: 50 },
        ],
        tx
      )
    );

    const rows = await db.query.orderDiscount.findMany({
      where: { orderId: order.id },
      columns: { discountId: true, code: true, discountCents: true },
    });
    expect(rows.sort((a, b) => b.discountCents - a.discountCents)).toEqual([
      { discountId: d1.id, code: 'SAVE10', discountCents: 100 },
      { discountId: d2.id, code: null, discountCents: 50 },
    ]);
    expect((await getDiscount(d1.id))?.usedCount).toBe(3);
    expect((await getDiscount(d2.id))?.usedCount).toBe(1);
  });

  it('parseDiscountFormData requires a code, type and positive value', () => {
    const form = (fields) => {
      const data = new FormData();
      for (const [key, value] of Object.entries(fields)) data.set(key, value);
      return data;
    };
    expect(parseDiscountFormData(form({}))).toEqual({
      error: 'Code is required.',
    });
    expect(parseDiscountFormData(form({ code: 'x' }))).toEqual({
      error: 'Type is required.',
    });
    expect(parseDiscountFormData(form({ code: 'x', type: 'percent' }))).toEqual(
      { error: 'Value must be greater than 0.' }
    );
    expect(
      parseDiscountFormData(
        form({ code: 'x', type: 'fixed', value: '100', currency: 'EURO' })
      )
    ).toEqual({ error: 'Currency must be a 3-letter ISO 4217 code.' });
    expect(
      parseDiscountFormData(
        form({
          code: 'x',
          type: 'percent',
          value: '5',
          minSubtotalCents: '1000',
          maxUsesCount: '3',
          expiresAt: '2030-01-01',
        }),
        { active: false }
      )
    ).toEqual({
      data: {
        code: 'X',
        type: 'percent',
        value: 5,
        minSubtotalCents: 1000,
        maxUsesCount: 3,
        currency: null,
        expiresAt: new Date('2030-01-01'),
        active: false,
      },
    });
  });
});
