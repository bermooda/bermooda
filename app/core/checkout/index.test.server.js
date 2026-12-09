// app/core/checkout/index.test.server.js

import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { expectCalledWith, match } from '#/test/helpers/expect.js';
import { clearAllMocks, fn, mockModule } from '#/test/helpers/mock.js';

// ---------------------------------------------------------------------------
// Mocks — must be hoisted before imports
// ---------------------------------------------------------------------------

await mockModule('#/libs/prisma.server.js', {
  default: {
    cart: {
      findUnique: fn(),
    },
    checkoutSession: {
      create: fn(),
      findUnique: fn(),
      update: fn(),
    },
  },
});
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

const { default: prisma } = await import('#/libs/prisma.server.js');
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

function makeSession(overrides = {}) {
  return {
    id: 'sess_1',
    cartId: 'cart_1',
    step: 'checkout',
    shippingAddressJson: null,
    billingAddressJson: null,
    shippingOptionJson: null,
    paymentIntentId: null,
    couponCode: null,
    cart: makeTotalsCart(),
    ...overrides,
  };
}

beforeEach(() => {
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
  it('calls lockCart with the provided cartId', async () => {
    lockCart.mockResolvedValue({ id: 'cart_1', lockedAt: new Date() });
    prisma.checkoutSession.create.mockResolvedValue(makeSession());

    await createCheckoutSession('cart_1');

    expect(lockCart).toHaveBeenCalledWith('cart_1');
  });

  it('creates session with step=checkout and provided cartId', async () => {
    lockCart.mockResolvedValue({});
    prisma.checkoutSession.create.mockResolvedValue(makeSession());

    await createCheckoutSession('cart_1', { email: 'test@example.com' });

    expectCalledWith(prisma.checkoutSession.create, {
      data: match.objectContaining({
        cartId: 'cart_1',
        step: 'checkout',
        email: 'test@example.com',
      }),
    });
  });

  it('emits checkout.started after creating the session', async () => {
    const session = makeSession({
      id: 'sess_started',
      customerId: 'cust_1',
      email: 'checkout@example.com',
      salesChannelId: null,
    });
    lockCart.mockResolvedValue({});
    prisma.checkoutSession.create.mockResolvedValue(session);

    await createCheckoutSession('cart_1', {
      customerId: 'cust_1',
      email: 'checkout@example.com',
    });

    expect(queueEmit).toHaveBeenCalledWith('checkout.started', {
      sessionId: 'sess_started',
      cartId: 'cart_1',
      customerId: 'cust_1',
      email: 'checkout@example.com',
      salesChannelId: null,
    });
  });

  it('copies salesChannelId from cart when omitted', async () => {
    lockCart.mockResolvedValue({ id: 'cart_1', salesChannelId: 'ch_1' });
    prisma.checkoutSession.create.mockResolvedValue(
      makeSession({ salesChannelId: 'ch_1' })
    );

    await createCheckoutSession('cart_1');

    expectCalledWith(prisma.checkoutSession.create, {
      data: match.objectContaining({ salesChannelId: 'ch_1' }),
    });
  });

  it('uses explicit salesChannelId over cart channel', async () => {
    lockCart.mockResolvedValue({ id: 'cart_1', salesChannelId: 'ch_cart' });
    prisma.checkoutSession.create.mockResolvedValue(
      makeSession({ salesChannelId: 'ch_override' })
    );

    await createCheckoutSession('cart_1', { salesChannelId: 'ch_override' });

    expectCalledWith(prisma.checkoutSession.create, {
      data: match.objectContaining({ salesChannelId: 'ch_override' }),
    });
  });
});

describe('createCheckoutSessionFromCartToken', () => {
  it('throws when the cart token is not found', async () => {
    prisma.cart.findUnique.mockResolvedValue(null);

    await expect(
      createCheckoutSessionFromCartToken('missing-token')
    ).rejects.toMatchObject({
      code: 'CART_NOT_FOUND',
      status: 404,
    });
  });

  it('creates a checkout session for a valid cart token', async () => {
    prisma.cart.findUnique.mockResolvedValue({ id: 'cart_1', token: 'tok_1' });
    lockCart.mockResolvedValue({});
    prisma.checkoutSession.create.mockResolvedValue(makeSession());

    await createCheckoutSessionFromCartToken('tok_1', {
      email: 'buyer@example.com',
    });

    expect(lockCart).toHaveBeenCalledWith('cart_1');
    expectCalledWith(prisma.checkoutSession.create, {
      data: match.objectContaining({
        cartId: 'cart_1',
        email: 'buyer@example.com',
      }),
    });
  });
});

// ---------------------------------------------------------------------------
// updateCheckoutSession
// ---------------------------------------------------------------------------

describe('updateCheckoutSession', () => {
  it('saves shippingAddressJson and keeps step checkout', async () => {
    const session = makeSession({ step: 'checkout' });
    prisma.checkoutSession.findUnique.mockResolvedValue(session);
    prisma.checkoutSession.update.mockResolvedValue({
      ...session,
      step: 'checkout',
      shippingAddressJson: '{"country":"AU"}',
      cart: makeTotalsCart(),
    });
    computeActiveTax.mockResolvedValue({ taxCents: 0, rate: 0 });

    const result = await updateCheckoutSession('sess_1', {
      shippingAddressJson: '{"country":"AU"}',
    });

    expect(emitBefore).toHaveBeenCalledWith('checkout.advance', {
      sessionId: 'sess_1',
      session,
      fromStep: 'checkout',
      toStep: 'checkout',
      stepData: { shippingAddressJson: '{"country":"AU"}' },
    });

    expectCalledWith(
      prisma.checkoutSession.update,
      match.objectContaining({
        where: { id: 'sess_1' },
        data: match.objectContaining({
          shippingAddressJson: '{"country":"AU"}',
          step: 'checkout',
        }),
      })
    );
    expect(result.step).toBe('checkout');
    expect(result.totals).toBeDefined();
  });

  it('throws MISSING_SHIPPING_ADDRESS when requireComplete and address missing', async () => {
    const session = makeSession({ step: 'checkout' });
    prisma.checkoutSession.findUnique.mockResolvedValue(session);

    await expect(
      updateCheckoutSession(
        'sess_1',
        {
          shippingOptionJson: '{"id":"opt_1"}',
          paymentProvider: 'stripe',
        },
        { requireComplete: true }
      )
    ).rejects.toThrow('MISSING_SHIPPING_ADDRESS');
  });

  it('throws MISSING_SHIPPING_OPTION when requireComplete and shipping missing', async () => {
    const session = makeSession({ step: 'checkout' });
    prisma.checkoutSession.findUnique.mockResolvedValue(session);

    await expect(
      updateCheckoutSession(
        'sess_1',
        {
          shippingAddressJson: '{"country":"AU"}',
          paymentProvider: 'stripe',
        },
        { requireComplete: true }
      )
    ).rejects.toThrow('MISSING_SHIPPING_OPTION');
  });

  it('throws MISSING_PAYMENT_PROVIDER when requireComplete and provider missing', async () => {
    const session = makeSession({ step: 'checkout' });
    prisma.checkoutSession.findUnique.mockResolvedValue(session);

    await expect(
      updateCheckoutSession(
        'sess_1',
        {
          shippingAddressJson: '{"country":"AU"}',
          shippingOptionJson: '{"id":"opt_1","priceCents":1500}',
        },
        { requireComplete: true }
      )
    ).rejects.toThrow('MISSING_PAYMENT_PROVIDER');
  });
});
