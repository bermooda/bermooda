// app/core/cart/index.server.js
// Cart service: creation, line management, currency lock, guest merge, expiry.

import { randomUUID } from 'crypto';

import { and, eq, lt, notExists } from 'drizzle-orm';

import logger from '#/utils/logger.server.js';
import { oneRow } from '#/libs/db/errors/index.server.js';
import db from '#/libs/db/index.server.js';
import {
  Cart,
  CartLine,
  CheckoutSession,
} from '#/libs/db/schema/index.server.js';
import { queueEmit } from '#/core/events/job.server.js';
import {
  getCustomerGroupIds,
  resolveVariantPrice,
} from '#/core/pricing/index.server.js';

export { cartLineTotal, summarizeCartLines } from '#/core/cart/lines/index.js';

const CART_EXPIRY_MS = 30 * 24 * 60 * 60 * 1000;

async function findTitle(entityType, entityId, locale) {
  const translation = await db.query.translation.findFirst({
    where: { entityType, entityId, locale, field: 'title' },
  });
  return translation?.value ?? null;
}

// Variant title, else the product title (single-variant products usually have
// no variant title), else the raw variant id.
async function resolveTitleSnapshot(variantId, locale) {
  if (!locale) return variantId;

  const variantTitle = await findTitle('variant', variantId, locale);
  if (variantTitle) return variantTitle;

  const variant = await db.query.productVariant.findFirst({
    where: { id: variantId },
    columns: { productId: true },
  });
  const productTitle = variant
    ? await findTitle('product', variant.productId, locale)
    : null;

  return productTitle ?? variantId;
}

async function rotateCartToken(cartId, extraData = {}) {
  return oneRow(
    await db
      .update(Cart)
      .set({ token: randomUUID(), ...extraData })
      .where(eq(Cart.id, cartId))
      .returning()
  );
}

async function mergeLineIntoCart(cartId, guestLine, existingLines) {
  const match = existingLines.find((l) => l.variantId === guestLine.variantId);

  if (match) {
    return oneRow(
      await db
        .update(CartLine)
        .set({ quantity: match.quantity + guestLine.quantity })
        .where(eq(CartLine.id, match.id))
        .returning()
    );
  }

  const [line] = await db
    .insert(CartLine)
    .values({
      cartId,
      variantId: guestLine.variantId,
      quantity: guestLine.quantity,
      priceCentsSnapshot: guestLine.priceCentsSnapshot,
      titleSnapshot: guestLine.titleSnapshot,
    })
    .returning();
  return line;
}

// ---------------------------------------------------------------------------
// createCart
// ---------------------------------------------------------------------------

/**
 * Create a new cart with a UUID token and ~30-day expiry.
 *
 * @param {{ currency?: string, customerId?: string, salesChannelId?: string }} [options]
 * @returns {Promise<object>} created Cart
 */
export async function createCart({
  currency = 'USD',
  customerId,
  salesChannelId,
} = {}) {
  const token = randomUUID();
  const expiresAt = new Date(Date.now() + CART_EXPIRY_MS);

  const [cart] = await db
    .insert(Cart)
    .values({
      token,
      currency,
      customerId,
      expiresAt,
      salesChannelId: salesChannelId ?? null,
    })
    .returning();

  await queueEmit('cart.created', {
    cartId: cart.id,
    token: cart.token,
    currency: cart.currency,
    customerId: cart.customerId,
    salesChannelId: cart.salesChannelId,
    expiresAt: cart.expiresAt,
  });

  logger.info({ cartId: cart.id }, 'cart created');
  return cart;
}

// ---------------------------------------------------------------------------
// getCart
// ---------------------------------------------------------------------------

export async function getCart(token) {
  const cart = await db.query.cart.findFirst({
    where: { token },
    with: {
      lines: {
        with: { variant: true },
      },
    },
  });
  return cart ?? null;
}

// ---------------------------------------------------------------------------
// deleteCart
// ---------------------------------------------------------------------------

/**
 * Delete a cart by token.
 *
 * @param {string} token
 * @returns {Promise<boolean>} true when deleted, false when not found
 */
export async function deleteCart(token) {
  const cart = await db.query.cart.findFirst({ where: { token } });
  if (!cart) return false;

  await db.delete(Cart).where(eq(Cart.id, cart.id));
  return true;
}

// ---------------------------------------------------------------------------
// addLine
// ---------------------------------------------------------------------------

export async function addLine(
  cartId,
  variantId,
  quantity,
  { currency, locale, customerId } = {}
) {
  const cart = await db.query.cart.findFirst({ where: { id: cartId } });
  if (!cart) {
    throw new Error('CART_NOT_FOUND');
  }

  // Enforce currency lock: caller-supplied currency must match the cart's currency.
  if (currency && cart.currency !== currency) {
    throw new Error('CURRENCY_MISMATCH');
  }

  const customerGroupIds = customerId
    ? await getCustomerGroupIds(customerId)
    : [];

  const titleSnapshot = await resolveTitleSnapshot(variantId, locale);

  // Upsert: increment quantity if a line already exists for this variant.
  const existing = await db.query.cartLine.findFirst({
    where: { cartId, variantId },
  });

  const lineQuantity = existing ? existing.quantity + quantity : quantity;
  const resolved = await resolveVariantPrice({
    variantId,
    currency: cart.currency,
    quantity: lineQuantity,
    customerGroupIds,
  });

  if (!resolved) {
    throw new Error('PRICE_NOT_FOUND');
  }

  const [line] = existing
    ? await db
        .update(CartLine)
        .set({
          quantity: lineQuantity,
          priceCentsSnapshot: resolved.priceCents,
        })
        .where(eq(CartLine.id, existing.id))
        .returning()
    : await db
        .insert(CartLine)
        .values({
          cartId,
          variantId,
          quantity: lineQuantity,
          priceCentsSnapshot: resolved.priceCents,
          titleSnapshot,
        })
        .returning();

  await queueEmit('cart.itemAdded', {
    cartId,
    variantId,
    quantity,
    lineId: line.id,
  });

  return line;
}

// ---------------------------------------------------------------------------
// setCartCurrency
// ---------------------------------------------------------------------------

/**
 * Move a cart to another currency, repricing every line in it, so shoppers
 * can switch currency after adding items. All-or-nothing: when any line has
 * no price in `currency`, throws PRICE_NOT_FOUND and leaves the cart as is.
 *
 * @param {string} cartId
 * @param {string} currency
 * @returns {Promise<object>} updated Cart
 */
export async function setCartCurrency(cartId, currency) {
  const cart = await db.query.cart.findFirst({
    where: { id: cartId },
    with: { lines: true },
  });
  if (!cart) {
    throw new Error('CART_NOT_FOUND');
  }
  if (cart.currency === currency) return cart;

  const customerGroupIds = cart.customerId
    ? await getCustomerGroupIds(cart.customerId)
    : [];
  const repriced = await Promise.all(
    cart.lines.map(async (line) => {
      const resolved = await resolveVariantPrice({
        variantId: line.variantId,
        currency,
        quantity: line.quantity,
        customerGroupIds,
      });
      if (!resolved) {
        throw new Error('PRICE_NOT_FOUND');
      }
      return { id: line.id, priceCents: resolved.priceCents };
    })
  );

  const updated = await db.transaction(async (tx) => {
    for (const line of repriced) {
      await tx
        .update(CartLine)
        .set({ priceCentsSnapshot: line.priceCents })
        .where(eq(CartLine.id, line.id));
    }
    return oneRow(
      await tx
        .update(Cart)
        .set({ currency })
        .where(eq(Cart.id, cartId))
        .returning()
    );
  });

  await queueEmit('cart.updated', { cartId, currency });

  return updated;
}

// ---------------------------------------------------------------------------
// removeLine
// ---------------------------------------------------------------------------

/** The line is not in the cart (`code: 'LINE_NOT_FOUND'`, status 404). */
function lineNotFound() {
  return Object.assign(new Error('Cart line not found'), {
    code: 'LINE_NOT_FOUND',
    status: 404,
  });
}

export async function removeLine(cartId, lineId) {
  const deleted = await db
    .delete(CartLine)
    .where(and(eq(CartLine.id, lineId), eq(CartLine.cartId, cartId)))
    .returning({ id: CartLine.id });
  if (deleted.length === 0) throw lineNotFound();

  await queueEmit('cart.itemRemoved', {
    cartId,
    lineId,
  });
}

// ---------------------------------------------------------------------------
// updateQuantity
// ---------------------------------------------------------------------------

export async function updateQuantity(cartId, lineId, quantity) {
  if (quantity <= 0) {
    return removeLine(cartId, lineId);
  }

  const existingLine = await db.query.cartLine.findFirst({
    where: { id: lineId, cartId },
  });
  if (!existingLine) {
    throw lineNotFound();
  }

  const cart = await db.query.cart.findFirst({ where: { id: cartId } });
  if (!cart) {
    throw new Error('CART_NOT_FOUND');
  }

  const customerGroupIds = cart.customerId
    ? await getCustomerGroupIds(cart.customerId)
    : [];
  const resolved = await resolveVariantPrice({
    variantId: existingLine.variantId,
    currency: cart.currency,
    quantity,
    customerGroupIds,
  });

  if (!resolved) {
    throw new Error('PRICE_NOT_FOUND');
  }

  const [line] = await db
    .update(CartLine)
    .set({
      quantity,
      priceCentsSnapshot: resolved.priceCents,
    })
    .where(and(eq(CartLine.id, lineId), eq(CartLine.cartId, cartId)))
    .returning();
  if (!line) throw lineNotFound();

  await queueEmit('cart.updated', {
    cartId,
    lineId: line.id,
    quantity: line.quantity,
  });

  return line;
}

// ---------------------------------------------------------------------------
// mergeGuestCart
// ---------------------------------------------------------------------------

export async function mergeGuestCart(guestToken, customerId) {
  const guestCart = await db.query.cart.findFirst({
    where: { token: guestToken },
    with: { lines: true },
  });

  if (!guestCart) return null;

  if (guestCart.customerId && guestCart.customerId !== customerId) {
    return null; // cart already belongs to another customer
  }

  const customerCart = await db.query.cart.findFirst({
    where: { customerId, lockedAt: { isNull: true } },
    with: { lines: true },
  });

  if (!customerCart) {
    // No existing customer cart — reassign guest cart, rotate token.
    return rotateCartToken(guestCart.id, { customerId });
  }

  // Customer already has a cart — merge guest lines into it, then delete guest cart.
  if (guestCart.currency !== customerCart.currency) {
    // Cannot merge carts with different currencies; discard guest cart
    await db.delete(Cart).where(eq(Cart.id, guestCart.id));
    return customerCart;
  }

  for (const guestLine of guestCart.lines) {
    await mergeLineIntoCart(customerCart.id, guestLine, customerCart.lines);
  }

  await db.delete(Cart).where(eq(Cart.id, guestCart.id));

  return rotateCartToken(customerCart.id);
}

// ---------------------------------------------------------------------------
// expireCarts
// ---------------------------------------------------------------------------

export async function expireCarts() {
  // skip carts with active checkouts to avoid FK constraint violations
  const deleted = await db
    .delete(Cart)
    .where(
      and(
        lt(Cart.expiresAt, new Date()),
        notExists(
          db
            .select({ id: CheckoutSession.id })
            .from(CheckoutSession)
            .where(eq(CheckoutSession.cartId, Cart.id))
        )
      )
    )
    .returning({ id: Cart.id });
  const result = { count: deleted.length };
  logger.info({ count: result.count }, 'expired carts deleted');
  return result;
}

// ---------------------------------------------------------------------------
// lockCart / unlockCart
// ---------------------------------------------------------------------------

export async function lockCart(cartId) {
  return oneRow(
    await db
      .update(Cart)
      .set({ lockedAt: new Date() })
      .where(eq(Cart.id, cartId))
      .returning()
  );
}

export async function unlockCart(cartId) {
  return oneRow(
    await db
      .update(Cart)
      .set({ lockedAt: null })
      .where(eq(Cart.id, cartId))
      .returning()
  );
}
