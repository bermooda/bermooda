// app/core/cart/index.test.server.js
// The cart service against the test database; pricing and events are mocked.

import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import {
  AbandonedCartSend,
  AbandonedCartSequence,
  Cart,
  CartLine,
  CheckoutSession,
  SalesChannel,
  Translation,
} from '#/libs/db/schema/index.server.js';

import { db, resetDatabase } from '#/test/helpers/db.js';
import { expectCalledWith, match } from '#/test/helpers/expect.js';
import { clearAllMocks, fn, mockModule } from '#/test/helpers/mock.js';
import {
  insertCustomer,
  insertRow,
  insertVariant,
} from '#/test/helpers/rows.js';

await mockModule('#/utils/logger.server.js', {
  default: { info: fn(), error: fn() },
});

await mockModule('#/core/pricing/index.server.js', {
  getCustomerGroupIds: fn(async () => []),
  resolveVariantPrice: fn(),
});

await mockModule('#/core/events/job.server.js', {
  queueEmit: fn(),
});

const {
  createCart,
  getCart,
  addLine,
  removeLine,
  updateQuantity,
  mergeGuestCart,
  expireCarts,
  lockCart,
  unlockCart,
  deleteCart,
  setCartCurrency,
} = await import('#/core/cart/index.server.js');
const { queueEmit } = await import('#/core/events/job.server.js');
const { getCustomerGroupIds, resolveVariantPrice } =
  await import('#/core/pricing/index.server.js');

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

beforeEach(async () => {
  await resetDatabase();
  clearAllMocks();
  getCustomerGroupIds.mockResolvedValue([]);
  resolveVariantPrice.mockResolvedValue({ priceCents: 1000, source: 'base' });
});

/** A cart row (currency USD unless given). */
function insertCart(values = {}) {
  return insertRow(Cart, {
    token: `tok-${Math.random()}`,
    ...values,
  });
}

/** @param {string} cartId */
function linesOf(cartId) {
  return db.query.cartLine.findMany({
    where: { cartId },
    orderBy: { createdAt: 'asc' },
  });
}

// ---------------------------------------------------------------------------
// createCart
// ---------------------------------------------------------------------------

describe('createCart', () => {
  it('generates a UUID token and sets expiresAt ~30 days from now', async () => {
    const before = Date.now();
    const cart = await createCart({ currency: 'USD' });
    const after = Date.now();
    const thirtyDaysMs = 30 * 24 * 60 * 60 * 1000;

    expect(cart.token).toMatch(UUID);
    expect(cart.expiresAt.getTime()).toBeGreaterThanOrEqual(
      before + thirtyDaysMs - 100
    );
    expect(cart.expiresAt.getTime()).toBeLessThanOrEqual(
      after + thirtyDaysMs + 100
    );
    expect(await db.query.cart.findFirst({ where: { id: cart.id } })).toEqual(
      cart
    );
  });

  it('uses USD as default currency when none provided', async () => {
    const cart = await createCart();
    expect(cart.currency).toBe('USD');
  });

  it('stores customerId and salesChannelId, and emits cart.created', async () => {
    const customer = await insertCustomer();
    const channel = await insertRow(SalesChannel, {
      name: 'Web',
      handle: 'web',
    });

    const cart = await createCart({
      currency: 'EUR',
      customerId: customer.id,
      salesChannelId: channel.id,
    });

    expect(cart.customerId).toBe(customer.id);
    expect(cart.salesChannelId).toBe(channel.id);
    expectCalledWith(
      queueEmit,
      'cart.created',
      match.objectContaining({
        cartId: cart.id,
        token: cart.token,
        currency: 'EUR',
        customerId: customer.id,
        salesChannelId: channel.id,
        expiresAt: match.any(Date),
      })
    );
  });
});

describe('getCart', () => {
  it('returns the cart with its lines and their variants', async () => {
    const variant = await insertVariant({ sku: 'HAT' });
    const cart = await insertCart({ token: 'tok_1' });
    await insertRow(CartLine, {
      cartId: cart.id,
      variantId: variant.id,
      quantity: 2,
      priceCentsSnapshot: 500,
      titleSnapshot: 'Hat',
    });

    const found = await getCart('tok_1');

    expect(found?.id).toBe(cart.id);
    expect(found?.lines.length).toBe(1);
    expect(found?.lines[0].variant?.sku).toBe('HAT');
  });

  it('returns null for an unknown token', async () => {
    expect(await getCart('missing')).toBe(null);
  });
});

describe('deleteCart', () => {
  it('returns false when the cart token is not found', async () => {
    await expect(deleteCart('missing')).resolves.toBe(false);
  });

  it('deletes the cart and its lines when the token exists', async () => {
    const cart = await insertCart({ token: 'tok_1' });
    await insertRow(CartLine, {
      cartId: cart.id,
      quantity: 1,
      priceCentsSnapshot: 100,
      titleSnapshot: 'x',
    });

    await expect(deleteCart('tok_1')).resolves.toBe(true);
    expect(await db.query.cart.findMany()).toEqual([]);
    expect(await db.query.cartLine.findMany()).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// addLine
// ---------------------------------------------------------------------------

describe('addLine', () => {
  it('throws CART_NOT_FOUND when cart does not exist', async () => {
    await expect(addLine('missing_cart', 'variant_1', 1)).rejects.toThrow(
      'CART_NOT_FOUND'
    );
  });

  it('throws CURRENCY_MISMATCH when caller currency differs from cart currency', async () => {
    const cart = await insertCart();
    await expect(
      addLine(cart.id, 'variant_1', 1, { currency: 'EUR', locale: 'en' })
    ).rejects.toThrow('CURRENCY_MISMATCH');
  });

  it('throws PRICE_NOT_FOUND when the variant has no price', async () => {
    const cart = await insertCart();
    const variant = await insertVariant();
    resolveVariantPrice.mockResolvedValue(null);

    await expect(
      addLine(cart.id, variant.id, 1, { currency: 'USD', locale: 'en' })
    ).rejects.toThrow('PRICE_NOT_FOUND');
    expect(await linesOf(cart.id)).toEqual([]);
  });

  it('increments quantity and reprices when a line exists for the variant', async () => {
    const customer = await insertCustomer();
    const cart = await insertCart({ customerId: customer.id });
    const variant = await insertVariant();
    const existing = await insertRow(CartLine, {
      cartId: cart.id,
      variantId: variant.id,
      quantity: 2,
      priceCentsSnapshot: 1000,
      titleSnapshot: 'Hat',
    });
    getCustomerGroupIds.mockResolvedValue(['g1']);
    resolveVariantPrice.mockResolvedValue({ priceCents: 800, source: 'tier' });

    const line = await addLine(cart.id, variant.id, 3, {
      locale: 'en',
      customerId: customer.id,
    });

    expect(resolveVariantPrice).toHaveBeenCalledWith({
      variantId: variant.id,
      currency: 'USD',
      quantity: 5,
      customerGroupIds: ['g1'],
    });
    expect(line.id).toBe(existing.id);
    expect(line.quantity).toBe(5);
    expect(line.priceCentsSnapshot).toBe(800);
    expect((await linesOf(cart.id)).length).toBe(1);
    expectCalledWith(queueEmit, 'cart.itemAdded', {
      cartId: cart.id,
      variantId: variant.id,
      quantity: 3,
      lineId: existing.id,
    });
  });

  it('creates a line titled with the variant translation', async () => {
    const cart = await insertCart();
    const variant = await insertVariant();
    await insertRow(Translation, {
      entityType: 'variant',
      entityId: variant.id,
      locale: 'en',
      field: 'title',
      value: 'Red Hat',
    });

    const line = await addLine(cart.id, variant.id, 2, { locale: 'en' });

    expect(line).toMatchObject({
      cartId: cart.id,
      variantId: variant.id,
      quantity: 2,
      priceCentsSnapshot: 1000,
      titleSnapshot: 'Red Hat',
    });
  });

  it('falls back to the product title when the variant has no title', async () => {
    const cart = await insertCart();
    const variant = await insertVariant();
    await insertRow(Translation, {
      entityType: 'product',
      entityId: variant.productId,
      locale: 'en',
      field: 'title',
      value: 'Hat',
    });

    const line = await addLine(cart.id, variant.id, 1, { locale: 'en' });

    expect(line.titleSnapshot).toBe('Hat');
  });

  it('falls back to the variant id when there is no translation or locale', async () => {
    const cart = await insertCart();
    const variant = await insertVariant();

    const translated = await addLine(cart.id, variant.id, 1, { locale: 'en' });
    expect(translated.titleSnapshot).toBe(variant.id);

    const other = await insertVariant();
    const untranslated = await addLine(cart.id, other.id, 1);
    expect(untranslated.titleSnapshot).toBe(other.id);
  });
});

// ---------------------------------------------------------------------------
// setCartCurrency
// ---------------------------------------------------------------------------

describe('setCartCurrency', () => {
  async function cartWithLines() {
    const cart = await insertCart({ currency: 'USD' });
    const a = await insertVariant();
    const b = await insertVariant();
    for (const [variant, quantity] of [
      [a, 1],
      [b, 2],
    ]) {
      await insertRow(CartLine, {
        cartId: cart.id,
        variantId: variant.id,
        quantity,
        priceCentsSnapshot: 1000,
        titleSnapshot: 'x',
      });
    }
    return { cart, a, b };
  }

  it('throws CART_NOT_FOUND when the cart is missing', async () => {
    await expect(setCartCurrency('missing', 'EUR')).rejects.toThrow(
      'CART_NOT_FOUND'
    );
  });

  it('returns the cart unchanged when the currency already matches', async () => {
    const { cart } = await cartWithLines();
    const result = await setCartCurrency(cart.id, 'USD');
    expect(result.currency).toBe('USD');
    expect(resolveVariantPrice).not.toHaveBeenCalled();
  });

  it('reprices every line and switches the cart currency', async () => {
    const { cart, a } = await cartWithLines();
    resolveVariantPrice.mockImplementation(async ({ variantId }) => ({
      priceCents: variantId === a.id ? 900 : 1800,
      source: 'base',
    }));

    const result = await setCartCurrency(cart.id, 'EUR');

    expect(result.currency).toBe('EUR');
    const prices = (await linesOf(cart.id))
      .map((line) => line.priceCentsSnapshot)
      .sort();
    expect(prices).toEqual([1800, 900]);
    expectCalledWith(queueEmit, 'cart.updated', {
      cartId: cart.id,
      currency: 'EUR',
    });
  });

  it('leaves the cart untouched when a line has no price in the new currency', async () => {
    const { cart, b } = await cartWithLines();
    resolveVariantPrice.mockImplementation(async ({ variantId }) =>
      variantId === b.id ? null : { priceCents: 900, source: 'base' }
    );

    await expect(setCartCurrency(cart.id, 'EUR')).rejects.toThrow(
      'PRICE_NOT_FOUND'
    );
    const stored = await db.query.cart.findFirst({ where: { id: cart.id } });
    expect(stored?.currency).toBe('USD');
    expect(
      (await linesOf(cart.id)).every((line) => line.priceCentsSnapshot === 1000)
    ).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// removeLine / updateQuantity
// ---------------------------------------------------------------------------

async function cartWithLine(quantity = 1) {
  const cart = await insertCart();
  const variant = await insertVariant();
  const line = await insertRow(CartLine, {
    cartId: cart.id,
    variantId: variant.id,
    quantity,
    priceCentsSnapshot: 1000,
    titleSnapshot: 'x',
  });
  return { cart, variant, line };
}

describe('removeLine', () => {
  it('throws LINE_NOT_FOUND when the line is not in the cart', async () => {
    const { line } = await cartWithLine();
    const other = await insertCart();

    await expect(removeLine(other.id, line.id)).rejects.toMatchObject({
      code: 'LINE_NOT_FOUND',
      status: 404,
    });
    expect((await db.query.cartLine.findMany()).length).toBe(1);
  });

  it('deletes the line and emits cart.itemRemoved', async () => {
    const { cart, line } = await cartWithLine();

    await removeLine(cart.id, line.id);

    expect(await linesOf(cart.id)).toEqual([]);
    expectCalledWith(queueEmit, 'cart.itemRemoved', {
      cartId: cart.id,
      lineId: line.id,
    });
  });
});

describe('updateQuantity', () => {
  it('throws LINE_NOT_FOUND when the line is not in the cart', async () => {
    const { line } = await cartWithLine();
    const other = await insertCart();
    await expect(updateQuantity(other.id, line.id, 2)).rejects.toMatchObject({
      code: 'LINE_NOT_FOUND',
    });
  });

  it('removes the line when quantity is 0 or negative', async () => {
    for (const quantity of [0, -1]) {
      const { cart, line } = await cartWithLine();
      await updateQuantity(cart.id, line.id, quantity);
      expect(await linesOf(cart.id)).toEqual([]);
    }
  });

  it('updates quantity and price when quantity is positive', async () => {
    const { cart, variant, line } = await cartWithLine(1);
    resolveVariantPrice.mockResolvedValue({ priceCents: 700, source: 'tier' });

    const updated = await updateQuantity(cart.id, line.id, 4);

    expect(resolveVariantPrice).toHaveBeenCalledWith({
      variantId: variant.id,
      currency: 'USD',
      quantity: 4,
      customerGroupIds: [],
    });
    expect(updated).toMatchObject({
      id: line.id,
      quantity: 4,
      priceCentsSnapshot: 700,
    });
    expectCalledWith(queueEmit, 'cart.updated', {
      cartId: cart.id,
      lineId: line.id,
      quantity: 4,
    });
  });
});

// ---------------------------------------------------------------------------
// mergeGuestCart
// ---------------------------------------------------------------------------

describe('mergeGuestCart', () => {
  it('reassigns the guest cart to the customer and rotates its token', async () => {
    const customer = await insertCustomer();
    const guest = await insertCart({ token: 'guest-token' });

    const result = await mergeGuestCart('guest-token', customer.id);

    expect(result.id).toBe(guest.id);
    expect(result.customerId).toBe(customer.id);
    expect(result.token).toMatch(UUID);
  });

  it('merges guest lines into the customer cart, deletes the guest cart, rotates the token', async () => {
    const customer = await insertCustomer();
    const v1 = await insertVariant();
    const v2 = await insertVariant();
    const guest = await insertCart({ token: 'guest-token' });
    const own = await insertCart({ token: 'own', customerId: customer.id });
    await insertRow(CartLine, {
      cartId: own.id,
      variantId: v1.id,
      quantity: 1,
      priceCentsSnapshot: 500,
      titleSnapshot: 'A',
    });
    for (const [variant, quantity] of [
      [v1, 3],
      [v2, 1],
    ]) {
      await insertRow(CartLine, {
        cartId: guest.id,
        variantId: variant.id,
        quantity,
        priceCentsSnapshot: 500,
        titleSnapshot: 'G',
      });
    }

    const result = await mergeGuestCart('guest-token', customer.id);

    expect(result.id).toBe(own.id);
    expect(result.token).not.toBe('own');
    expect(await db.query.cart.findFirst({ where: { id: guest.id } })).toBe(
      undefined
    );
    const lines = await linesOf(own.id);
    const quantities = Object.fromEntries(
      lines.map((line) => [line.variantId, line.quantity])
    );
    expect(quantities).toEqual({ [v1.id]: 4, [v2.id]: 1 });
  });

  it('deletes the guest cart and returns the customer cart when currencies differ', async () => {
    const customer = await insertCustomer();
    const guest = await insertCart({ token: 'guest-token', currency: 'EUR' });
    const own = await insertCart({ token: 'own', customerId: customer.id });

    const result = await mergeGuestCart('guest-token', customer.id);

    expect(result).toMatchObject({ id: own.id, currency: 'USD', token: 'own' });
    expect(await db.query.cart.findFirst({ where: { id: guest.id } })).toBe(
      undefined
    );
  });

  it('ignores locked customer carts', async () => {
    const customer = await insertCustomer();
    const guest = await insertCart({ token: 'guest-token' });
    await insertCart({ customerId: customer.id, lockedAt: new Date() });

    const result = await mergeGuestCart('guest-token', customer.id);

    expect(result.id).toBe(guest.id);
  });

  it('returns null for an unknown token or a cart another customer owns', async () => {
    const owner = await insertCustomer();
    const customer = await insertCustomer();
    await insertCart({ token: 'guest-token', customerId: owner.id });

    expect(await mergeGuestCart('missing', customer.id)).toBe(null);
    expect(await mergeGuestCart('guest-token', customer.id)).toBe(null);
  });
});

// ---------------------------------------------------------------------------
// lockCart / unlockCart / expireCarts
// ---------------------------------------------------------------------------

describe('lockCart / unlockCart', () => {
  it('sets and clears lockedAt', async () => {
    const cart = await insertCart();
    const before = Date.now();

    const locked = await lockCart(cart.id);
    expect(locked.lockedAt).toBeInstanceOf(Date);
    expect(locked.lockedAt.getTime()).toBeGreaterThanOrEqual(before - 5);

    const unlocked = await unlockCart(cart.id);
    expect(unlocked.lockedAt).toBe(null);
  });

  it('throws for an unknown cart', async () => {
    await expect(lockCart('missing')).rejects.toMatchObject({
      code: 'DB_RECORD_NOT_FOUND',
    });
  });
});

describe('expireCarts', () => {
  const DAY = 24 * 60 * 60 * 1000;
  const daysAgo = (days) => new Date(Date.now() - days * DAY);
  const cartIds = async () =>
    (await db.query.cart.findMany()).map((cart) => cart.id).sort();
  /** A cart past its expiry date and without a change for `days` days. */
  const insertIdleCart = (days, values = {}) =>
    insertCart({
      expiresAt: daysAgo(1),
      updatedAt: daysAgo(days),
      ...values,
    });

  it('deletes expired carts without checkouts', async () => {
    const expired = await insertIdleCart(31);
    const checkingOut = await insertIdleCart(31);
    await insertRow(CheckoutSession, { cartId: checkingOut.id });
    const current = await insertIdleCart(31, {
      expiresAt: new Date(Date.now() + 60_000),
    });
    const noExpiry = await insertIdleCart(31, { expiresAt: null });

    const result = await expireCarts();

    expect(result).toEqual({ count: 1 });
    const left = (await db.query.cart.findMany()).map((cart) => cart.id).sort();
    expect(left).toEqual([checkingOut.id, current.id, noExpiry.id].sort());
    expect(left).not.toContain(expired.id);
  });

  it('keeps expired carts that are still in use', async () => {
    const changed = await insertIdleCart(5);
    const lineChanged = await insertIdleCart(31);
    await insertRow(CartLine, {
      cartId: lineChanged.id,
      quantity: 1,
      priceCentsSnapshot: 100,
      titleSnapshot: 'Hat',
      updatedAt: daysAgo(5),
    });

    expect(await expireCarts()).toEqual({ count: 0 });
    expect(await cartIds()).toEqual([changed.id, lineChanged.id].sort());
  });

  it('deletes year-old abandoned checkouts with their cart, lines and reminders', async () => {
    const cart = await insertIdleCart(400, { lockedAt: daysAgo(400) });
    await insertRow(CartLine, {
      cartId: cart.id,
      quantity: 1,
      priceCentsSnapshot: 100,
      titleSnapshot: 'Hat',
      updatedAt: daysAgo(400),
    });
    await insertRow(CheckoutSession, {
      cartId: cart.id,
      email: 'buyer@example.com',
      updatedAt: daysAgo(366),
    });
    const sequence = await insertRow(AbandonedCartSequence, {
      name: 'First',
      stepNumber: 1,
      delayMinutes: 60,
      subject: 'Your cart',
    });
    await insertRow(AbandonedCartSend, {
      cartId: cart.id,
      sequenceId: sequence.id,
      email: 'buyer@example.com',
    });
    const newer = await insertIdleCart(400);
    await insertRow(CheckoutSession, {
      cartId: newer.id,
      updatedAt: daysAgo(364),
    });

    expect(await expireCarts()).toEqual({ count: 1 });

    expect(await cartIds()).toEqual([newer.id]);
    expect(await db.query.cartLine.findMany()).toEqual([]);
    expect(await db.query.abandonedCartSend.findMany()).toEqual([]);
    const sessions = await db.query.checkoutSession.findMany();
    expect(sessions.map((session) => session.cartId)).toEqual([newer.id]);
  });

  it('keeps a cart with a completed checkout, whatever its age', async () => {
    const cart = await insertIdleCart(900);
    for (const step of ['payment', 'completed']) {
      await insertRow(CheckoutSession, {
        cartId: cart.id,
        step,
        updatedAt: daysAgo(900),
      });
    }

    expect(await expireCarts()).toEqual({ count: 0 });
    expect(await db.query.checkoutSession.findMany()).toHaveLength(2);
  });
});
