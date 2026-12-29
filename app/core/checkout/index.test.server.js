// app/core/checkout/index.test.server.js

import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import {
  Cart,
  CartLine,
  CheckoutSession,
  SalesChannel,
} from '#/libs/db/schema/index.server.js';

import { db, resetDatabase } from '#/test/helpers/db.js';
import { expectCalledWith, match } from '#/test/helpers/expect.js';
import { clearAllMocks, fn, mockModule } from '#/test/helpers/mock.js';
import {
  insertCustomer,
  insertRow,
  insertVariant,
} from '#/test/helpers/rows.js';

// ---------------------------------------------------------------------------
// Mocks — must be hoisted before imports
// ---------------------------------------------------------------------------

await mockModule('#/core/pricing/index.server.js', {
  applyPriceListToCartLines: fn(),
  resolveCustomerGroupIds: fn(),
});
await mockModule('#/core/discounts/index.server.js', {
  resolvePromotions: fn(),
});
await mockModule('#/core/shipping/index.server.js', {
  getAllQuotes: fn(),
  resolveShippingOption: fn(),
});
await mockModule('#/core/tax/index.server.js', {
  computeActiveTax: fn(),
});
await mockModule('#/core/gift-cards/index.server.js', {
  resolveGiftCardRedemption: fn(),
});
await mockModule('#/core/events/job.server.js', {
  queueEmit: fn(),
});
await mockModule('#/core/cart/index.server.js', {
  lockCart: fn(),
});
await mockModule('#/core/events/index.server.js', {
  emitBefore: fn(),
});

const { lockCart } = await import('#/core/cart/index.server.js');
const {
  createCheckoutSession,
  createCheckoutSessionFromCartToken,
  updateCheckoutSession,
} = await import('#/core/checkout/pipeline.server.js');
const { computeTotals } = await import('#/core/checkout/totals.server.js');
const { resolvePromotions } = await import('#/core/discounts/index.server.js');
const { emitBefore } = await import('#/core/events/index.server.js');
const { queueEmit } = await import('#/core/events/job.server.js');
const { applyPriceListToCartLines, resolveCustomerGroupIds } =
  await import('#/core/pricing/index.server.js');
const { resolveShippingOption } =
  await import('#/core/shipping/index.server.js');
const { computeActiveTax } = await import('#/core/tax/index.server.js');

// ---------------------------------------------------------------------------
// Imports (after mocks)
// ---------------------------------------------------------------------------

import { makeCart } from '#/test/factories/cart.js';

function makeTotalsCart(overrides = {}) {
  return makeCart({
    lines: [
      { priceCentsSnapshot: 1000, quantity: 2 },
      { priceCentsSnapshot: 500, quantity: 1 },
    ],
    ...overrides,
  });
}

/** @param {Partial<typeof Cart.$inferInsert>} [values] */
function insertCart(values = {}) {
  return insertRow(Cart, { token: crypto.randomUUID(), ...values });
}

/**
 * A checkout session on a cart with two lines (subtotal 2500).
 *
 * @param {Partial<typeof CheckoutSession.$inferInsert>} [values]
 */
async function insertSession(values = {}) {
  const cart = await insertCart();
  for (const [priceCentsSnapshot, quantity] of [
    [1000, 2],
    [500, 1],
  ]) {
    const variant = await insertVariant();
    await insertRow(CartLine, {
      cartId: cart.id,
      variantId: variant.id,
      priceCentsSnapshot,
      quantity,
      titleSnapshot: 'Item',
    });
  }
  return insertRow(CheckoutSession, {
    cartId: cart.id,
    step: 'checkout',
    ...values,
  });
}

/** @param {string} id */
function findSession(id) {
  return db.query.checkoutSession.findFirst({ where: { id } });
}

beforeEach(async () => {
  await resetDatabase();
  clearAllMocks();
  emitBefore.mockResolvedValue(undefined);
  // Safe defaults
  resolveShippingOption.mockResolvedValue({ option: null, quotes: [] });
  computeActiveTax.mockResolvedValue({ taxCents: 0, rate: 0 });
  applyPriceListToCartLines.mockImplementation(async (cart) => cart);
  resolveCustomerGroupIds.mockResolvedValue([]);
  resolvePromotions.mockResolvedValue({
    applied: [],
    discountCents: 0,
    freeShipping: false,
    primaryCode: null,
  });
});

// ---------------------------------------------------------------------------
// computeTotals — subtotal calculation
// ---------------------------------------------------------------------------

describe('computeTotals — subtotal calculation', () => {
  it('correctly sums priceCentsSnapshot * quantity for each line', async () => {
    const cart = makeCart({
      lines: [
        { priceCentsSnapshot: 1000, quantity: 2 },
        { priceCentsSnapshot: 500, quantity: 1 },
      ],
    }); // 1000*2 + 500*1 = 2500

    const result = await computeTotals({ cart });

    expect(result.subtotalCents).toBe(2500);
  });

  it('returns subtotalCents=0 for a cart with no lines', async () => {
    const cart = makeCart({ lines: [] });

    const result = await computeTotals({ cart });

    expect(result.subtotalCents).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// computeTotals — no address → shippingCents=0, taxCents=0
// ---------------------------------------------------------------------------

describe('computeTotals — no shippingAddress', () => {
  it('returns shippingCents=0 and taxCents=0 when shippingAddress is null', async () => {
    const cart = makeTotalsCart();

    const result = await computeTotals({ cart, shippingAddress: null });

    expect(result.shippingCents).toBe(0);
    expect(result.taxCents).toBe(0);
    expect(resolveShippingOption).not.toHaveBeenCalled();
    expect(computeActiveTax).not.toHaveBeenCalled();
  });

  it('returns shippingCents=0 and taxCents=0 when shippingAddress is undefined', async () => {
    const cart = makeTotalsCart();

    const result = await computeTotals({ cart });

    expect(result.shippingCents).toBe(0);
    expect(result.taxCents).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// computeTotals — coupon / discount
// ---------------------------------------------------------------------------

describe('computeTotals — with coupon code', () => {
  it('applies discountCents from resolvePromotions result', async () => {
    const cart = makeTotalsCart();
    resolvePromotions.mockResolvedValue({
      applied: [{ code: 'SAVE10', discountCents: 250 }],
      discountCents: 250,
      freeShipping: false,
      primaryCode: 'SAVE10',
    });

    const result = await computeTotals({ cart, couponCode: 'SAVE10' });

    expectCalledWith(
      resolvePromotions,
      match.objectContaining({ couponCode: 'SAVE10' })
    );
    expect(result.discountCents).toBe(250);
    expect(result.totalCents).toBe(2500 - 250);
  });

  it('uses discountCents=0 when couponCode is not provided', async () => {
    const cart = makeTotalsCart();

    const result = await computeTotals({ cart });

    expect(result.discountCents).toBe(0);
  });

  it('silently sets discountCents=0 when resolvePromotions throws', async () => {
    const cart = makeTotalsCart();
    resolvePromotions.mockRejectedValue(new Error('DISCOUNT_EXPIRED'));

    const result = await computeTotals({ cart, couponCode: 'BADCODE' });

    expect(result.discountCents).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// computeTotals — shipping option selection
// ---------------------------------------------------------------------------

describe('computeTotals — shippingOptionId matching', () => {
  it('selects the matching option priceCents when shippingOptionId matches', async () => {
    const cart = makeTotalsCart();
    const address = { country: 'AU' };
    resolveShippingOption.mockResolvedValue({
      option: {
        id: 'flat_rate:domestic',
        priceCents: 1500,
        name: 'Domestic',
      },
      quotes: [],
    });
    computeActiveTax.mockResolvedValue({ taxCents: 0, rate: 0 });

    const result = await computeTotals({
      cart,
      shippingAddress: address,
      shippingOptionId: 'flat_rate:domestic',
    });

    expect(result.shippingCents).toBe(1500);
    expect(result.shippingOption).toMatchObject({ id: 'flat_rate:domestic' });
  });

  it('falls back to persisted shipping option when live quote is missing', async () => {
    const cart = makeTotalsCart();
    const address = { country: 'AU' };
    const persistedOption = {
      id: 'flat_rate:domestic',
      priceCents: 1500,
      name: 'Domestic',
    };
    resolveShippingOption.mockResolvedValue({
      option: persistedOption,
      quotes: [],
    });
    computeActiveTax.mockResolvedValue({ taxCents: 0, rate: 0 });

    const result = await computeTotals({
      cart,
      shippingAddress: address,
      shippingOptionId: 'flat_rate:domestic',
      shippingOption: persistedOption,
    });

    expect(result.shippingCents).toBe(1500);
    expect(result.shippingOption).toEqual(persistedOption);
  });

  it('uses shippingCents=0 when shippingOptionId does not match any quote', async () => {
    const cart = makeTotalsCart();
    const address = { country: 'AU' };
    resolveShippingOption.mockResolvedValue({
      option: null,
      quotes: [{ id: 'flat_rate:domestic', priceCents: 1500 }],
    });
    computeActiveTax.mockResolvedValue({ taxCents: 0, rate: 0 });

    const result = await computeTotals({
      cart,
      shippingAddress: address,
      shippingOptionId: 'unknown',
    });

    expect(result.shippingCents).toBe(0);
    expect(result.shippingOption).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// computeTotals — total formula
// ---------------------------------------------------------------------------

describe('computeTotals — totalCents formula', () => {
  it('totalCents = subtotal - discount + shipping + tax', async () => {
    const cart = makeTotalsCart(); // subtotal=2500
    const address = { country: 'AU' };
    resolvePromotions.mockResolvedValue({
      applied: [{ code: 'SAVE10', discountCents: 250 }],
      discountCents: 250,
      freeShipping: false,
      primaryCode: 'SAVE10',
    });
    resolveShippingOption.mockResolvedValue({
      option: { id: 'opt_1', priceCents: 1500 },
      quotes: [],
    });
    computeActiveTax.mockResolvedValue({ taxCents: 225, rate: 0.1 });

    const result = await computeTotals({
      cart,
      shippingAddress: address,
      couponCode: 'SAVE10',
      shippingOptionId: 'opt_1',
    });

    // 2500 - 250 + 1500 + 225 = 3975
    expect(result.subtotalCents).toBe(2500);
    expect(result.discountCents).toBe(250);
    expect(result.shippingCents).toBe(1500);
    expect(result.taxCents).toBe(225);
    expect(result.totalCents).toBe(3975);
  });
});

// ---------------------------------------------------------------------------
// createCheckoutSession — calls lockCart
// ---------------------------------------------------------------------------

describe('createCheckoutSession', () => {
  it('locks the cart and creates a session with step=checkout', async () => {
    const cart = await insertCart();
    lockCart.mockResolvedValue(cart);

    const session = await createCheckoutSession(cart.id, {
      email: 'test@example.com',
    });

    expect(lockCart).toHaveBeenCalledWith(cart.id);
    expect(await findSession(session.id)).toMatchObject({
      cartId: cart.id,
      step: 'checkout',
      email: 'test@example.com',
      customerId: null,
      salesChannelId: null,
    });
  });

  it('emits checkout.started after creating the session', async () => {
    const cart = await insertCart();
    const customer = await insertCustomer({ email: 'checkout@example.com' });
    lockCart.mockResolvedValue(cart);

    const session = await createCheckoutSession(cart.id, {
      customerId: customer.id,
      email: 'checkout@example.com',
    });

    expect(queueEmit).toHaveBeenCalledWith('checkout.started', {
      sessionId: session.id,
      cartId: cart.id,
      customerId: customer.id,
      email: 'checkout@example.com',
      salesChannelId: null,
    });
  });

  it('copies salesChannelId from cart when omitted, prefers an explicit one', async () => {
    const [cartChannel, override] = await Promise.all([
      insertRow(SalesChannel, { name: 'Cart', handle: 'cart' }),
      insertRow(SalesChannel, { name: 'Override', handle: 'override' }),
    ]);
    const cart = await insertCart({ salesChannelId: cartChannel.id });
    lockCart.mockResolvedValue(cart);

    const copied = await createCheckoutSession(cart.id);
    const explicit = await createCheckoutSession(cart.id, {
      salesChannelId: override.id,
    });

    expect(copied.salesChannelId).toBe(cartChannel.id);
    expect(explicit.salesChannelId).toBe(override.id);
  });
});

describe('createCheckoutSessionFromCartToken', () => {
  it('throws when the cart token is not found', async () => {
    await expect(
      createCheckoutSessionFromCartToken('missing-token')
    ).rejects.toMatchObject({
      code: 'CART_NOT_FOUND',
      status: 404,
    });
  });

  it('creates a checkout session for a valid cart token', async () => {
    const cart = await insertCart({ token: 'tok_1' });
    lockCart.mockResolvedValue(cart);

    const session = await createCheckoutSessionFromCartToken('tok_1', {
      email: 'buyer@example.com',
    });

    expect(lockCart).toHaveBeenCalledWith(cart.id);
    expect(session).toMatchObject({
      cartId: cart.id,
      email: 'buyer@example.com',
    });
  });
});

// ---------------------------------------------------------------------------
// updateCheckoutSession
// ---------------------------------------------------------------------------

describe('updateCheckoutSession', () => {
  it('saves shippingAddressJson, keeps step checkout and computes totals', async () => {
    const created = await insertSession();
    computeActiveTax.mockResolvedValue({ taxCents: 0, rate: 0 });

    const result = await updateCheckoutSession(created.id, {
      shippingAddressJson: '{"country":"AU"}',
    });

    expectCalledWith(
      emitBefore,
      'checkout.advance',
      match.objectContaining({
        sessionId: created.id,
        fromStep: 'checkout',
        toStep: 'checkout',
        stepData: { shippingAddressJson: '{"country":"AU"}' },
      })
    );
    expect(await findSession(created.id)).toMatchObject({
      step: 'checkout',
      shippingAddressJson: '{"country":"AU"}',
    });
    expect(result.step).toBe('checkout');
    expect(result.shippingAddressJson).toBe('{"country":"AU"}');
    expect(result.cart.lines).toHaveLength(2);
    expect(result.totals.subtotalCents).toBe(2500);
  });

  it('throws CHECKOUT_SESSION_NOT_FOUND for unknown sessions', async () => {
    await expect(updateCheckoutSession('missing', {})).rejects.toThrow(
      'CHECKOUT_SESSION_NOT_FOUND'
    );
  });

  it('refuses to change a checkout that placed its order', async () => {
    const session = await insertSession({ step: 'completed' });

    let error;
    await updateCheckoutSession(session.id, { email: 'new@example.com' }).catch(
      (err) => (error = err)
    );

    expect(error.code).toBe('CHECKOUT_SESSION_COMPLETED');
    expect(error.status).toBe(409);
    expect((await findSession(session.id)).step).toBe('completed');
  });

  it('throws MISSING_SHIPPING_ADDRESS when requireComplete and address missing', async () => {
    const session = await insertSession();

    await expect(
      updateCheckoutSession(
        session.id,
        {
          shippingOptionJson: '{"id":"opt_1"}',
          paymentProvider: 'stripe',
        },
        { requireComplete: true }
      )
    ).rejects.toThrow('MISSING_SHIPPING_ADDRESS');
  });

  it('throws MISSING_SHIPPING_OPTION when requireComplete and shipping missing', async () => {
    const session = await insertSession();

    await expect(
      updateCheckoutSession(
        session.id,
        {
          shippingAddressJson: '{"country":"AU"}',
          paymentProvider: 'stripe',
        },
        { requireComplete: true }
      )
    ).rejects.toThrow('MISSING_SHIPPING_OPTION');
  });

  it('throws MISSING_PAYMENT_PROVIDER when requireComplete and provider missing', async () => {
    const session = await insertSession();

    await expect(
      updateCheckoutSession(
        session.id,
        {
          shippingAddressJson: '{"country":"AU"}',
          shippingOptionJson: '{"id":"opt_1","priceCents":1500}',
        },
        { requireComplete: true }
      )
    ).rejects.toThrow('MISSING_PAYMENT_PROVIDER');
  });
});
