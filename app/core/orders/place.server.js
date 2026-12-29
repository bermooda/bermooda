// app/core/orders/place.server.js
// Transactional order placement from checkout.

import { and, eq } from 'drizzle-orm';

import logger from '#/utils/logger.server.js';
import { createReferenceNumber } from '#/utils/reference-number.server.js';
import { oneRow } from '#/libs/db/errors/index.server.js';
import db from '#/libs/db/index.server.js';
import {
  Cart,
  CartLine,
  CheckoutSession,
  Order,
  OrderLine,
} from '#/libs/db/schema/index.server.js';
import { cartLineTotal } from '#/core/cart/lines/index.js';
import { expandBundleInventoryItems } from '#/core/catalog/types/index.server.js';
import {
  CHECKOUT_COMPLETED_STEP,
  CHECKOUT_STEP,
} from '#/core/checkout/session.js';
import {
  buildComputeTotalsParams,
  CHECKOUT_CART_WITH,
  parseCheckoutSessionFields,
} from '#/core/checkout/session.server.js';
import { computeTotals } from '#/core/checkout/totals.server.js';
import { persistOrderDiscounts } from '#/core/discounts/index.server.js';
import { emitBefore } from '#/core/events/index.server.js';
import { queueEmit } from '#/core/events/job.server.js';
import { redeemGiftCard } from '#/core/gift-cards/index.server.js';
import { decrementInventory } from '#/core/inventory/index.server.js';
import { inventoryItemsFromLines } from '#/core/inventory/items/index.js';
import { redeemLoyaltyPoints } from '#/core/loyalty/index.server.js';
import { getEnabledCurrencies } from '#/core/settings/index.server.js';
import { redeemStoreCredit } from '#/core/store-credit/index.server.js';

/**
 * @param {object} order
 * @param {string} checkoutSessionId
 * @returns {object}
 */
function buildOrderEventPayload(order, checkoutSessionId) {
  return {
    orderId: order.id,
    orderNumber: order.orderNumber,
    checkoutSessionId,
    customerId: order.customerId,
    email: order.email,
    status: order.status,
    subtotalCents: order.subtotalCents,
    shippingCents: order.shippingCents,
    taxCents: order.taxCents,
    discountCents: order.discountCents,
    totalCents: order.totalCents,
    currency: order.currency,
  };
}

/** How often placement starts over when the cart changes under it. */
const MAX_PLACE_ATTEMPTS = 3;

/** The checkout or its cart changed after the order's totals were computed. */
class CheckoutChangedError extends Error {
  constructor() {
    super('CHECKOUT_CHANGED');
  }
}

/**
 * @param {string} checkoutSessionId
 */
async function findCheckout(checkoutSessionId) {
  return db.query.checkoutSession.findFirst({
    where: { id: checkoutSessionId },
    with: { cart: { with: CHECKOUT_CART_WITH } },
  });
}

/**
 * The order a completed checkout placed.
 *
 * @param {string} checkoutSessionId
 * @returns {Promise<object>}
 */
async function requirePlacedOrder(checkoutSessionId) {
  const order = await db.query.order.findFirst({
    where: { checkoutSessionId },
  });
  if (!order) throw new Error('CHECKOUT_SESSION_NOT_AT_REVIEW');
  return order;
}

/**
 * What the totals of a checkout depend on, to compare two reads of it.
 *
 * @param {typeof CheckoutSession.$inferSelect} session
 * @param {typeof Cart.$inferSelect} cart
 * @param {Array<typeof CartLine.$inferSelect>} lines
 * @returns {string}
 */
function checkoutFingerprint(session, cart, lines) {
  return JSON.stringify([
    session.customerId,
    session.salesChannelId,
    session.email,
    session.shippingAddressJson,
    session.billingAddressJson,
    session.shippingOptionJson,
    session.paymentProvider,
    session.couponCode,
    session.vatId,
    session.taxExempt,
    session.giftCardCode,
    session.storeCreditCents,
    session.loyaltyPointsCents,
    cart.currency,
    lines
      .map((line) => [
        line.id,
        line.variantId,
        line.quantity,
        line.priceCentsSnapshot,
      ])
      .sort(([a], [b]) => (a < b ? -1 : 1)),
  ]);
}

/**
 * Take a checkout for one order, inside the order's transaction: mark it
 * completed and empty its cart. Of several requests for the same checkout, or
 * for two checkouts of one cart, one gets it; the others wait here and then
 * find it taken.
 *
 * @param {import('#/libs/db/index.server.js').Transaction} tx
 * @param {NonNullable<Awaited<ReturnType<typeof findCheckout>>>} session the
 *   read the totals were computed from
 * @returns {Promise<boolean>} false when the checkout is already completed
 * @throws {CheckoutChangedError} when it is not what the totals are for
 */
async function claimCheckout(tx, session) {
  const [claimed] = await tx
    .update(CheckoutSession)
    .set({ step: CHECKOUT_COMPLETED_STEP })
    .where(
      and(
        eq(CheckoutSession.id, session.id),
        eq(CheckoutSession.step, CHECKOUT_STEP)
      )
    )
    .returning();
  if (!claimed) return false;

  const lines = await tx
    .delete(CartLine)
    .where(eq(CartLine.cartId, session.cartId))
    .returning();
  const cart = oneRow(
    await tx
      .update(Cart)
      .set({
        lockedAt: null,
        expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      })
      .where(eq(Cart.id, session.cartId))
      .returning()
  );

  if (
    checkoutFingerprint(claimed, cart, lines) !==
    checkoutFingerprint(session, session.cart, session.cart.lines)
  ) {
    throw new CheckoutChangedError();
  }
  return true;
}

/**
 * Transactionally place an order from a CheckoutSession that the checkout
 * form has saved (step `CHECKOUT_STEP`).
 *
 * A checkout places one order: placing it again, at the same time or later,
 * returns that order.
 *
 * Totals are computed before the transaction, which stays short (tax and
 * shipping providers may call other services) and needs one connection. When
 * the checkout or its cart changed in between, placement starts over with new
 * totals.
 *
 * All DB writes occur in a single transaction: stock, discounts, balances,
 * the order and its lines, the emptied cart and the completed checkout. It
 * fails as a whole when stock, a discount or a balance ran out meanwhile.
 * 'order.created' is emitted after it commits.
 *
 * @param {string} checkoutSessionId
 * @param {{ paymentProvider?: string, paymentIntentId?: string }} options
 * @returns {Promise<object>} the order
 */
export async function placeOrder(
  checkoutSessionId,
  { paymentProvider, paymentIntentId } = {}
) {
  const preSession = await findCheckout(checkoutSessionId);

  if (!preSession) {
    throw new Error('CHECKOUT_SESSION_NOT_FOUND');
  }

  if (preSession.step === CHECKOUT_COMPLETED_STEP) {
    return requirePlacedOrder(checkoutSessionId);
  }

  if (preSession.step !== CHECKOUT_STEP) {
    throw new Error('CHECKOUT_SESSION_NOT_AT_REVIEW');
  }

  if (preSession.cart.lines.length === 0) {
    throw new Error('CART_EMPTY');
  }

  // Carts created before the merchant disabled their currency must not
  // become orders in it.
  const enabledCurrencies = await getEnabledCurrencies();
  if (!enabledCurrencies.includes(preSession.cart.currency)) {
    throw new Error('CART_CURRENCY_DISABLED');
  }

  const preTotals = await computeTotals(
    buildComputeTotalsParams(preSession, preSession.cart)
  );

  await emitBefore('order.place', {
    checkoutSessionId,
    session: preSession,
    cart: preSession.cart,
    totals: preTotals,
  });

  let createdOrder = null;
  for (let attempt = 1; !createdOrder; attempt++) {
    try {
      createdOrder = await placeOnce(checkoutSessionId, {
        paymentProvider,
        paymentIntentId,
      });
      if (!createdOrder) return await requirePlacedOrder(checkoutSessionId);
    } catch (error) {
      if (
        !(error instanceof CheckoutChangedError) ||
        attempt >= MAX_PLACE_ATTEMPTS
      ) {
        throw error;
      }
    }
  }

  // After transaction commits — emit event
  const orderPayload = buildOrderEventPayload(createdOrder, checkoutSessionId);
  await queueEmit('order.created', orderPayload);
  await queueEmit('checkout.completed', orderPayload);

  logger.info(
    { orderId: createdOrder.id, orderNumber: createdOrder.orderNumber },
    'order placed'
  );

  return createdOrder;
}

/**
 * One attempt to place the order of a checkout as it is now.
 *
 * @param {string} checkoutSessionId
 * @param {{ paymentProvider?: string, paymentIntentId?: string }} options
 * @returns {Promise<typeof Order.$inferSelect | null>} null when another
 *   request completed the checkout
 */
async function placeOnce(
  checkoutSessionId,
  { paymentProvider, paymentIntentId }
) {
  const session = await findCheckout(checkoutSessionId);
  if (!session) throw new Error('CHECKOUT_SESSION_NOT_FOUND');
  if (session.step === CHECKOUT_COMPLETED_STEP) return null;

  const { cart } = session;
  const { lines } = cart;
  if (lines.length === 0) throw new Error('CART_EMPTY');

  const totals = await computeTotals(buildComputeTotalsParams(session, cart));
  const inventoryItems = await expandBundleInventoryItems(
    inventoryItemsFromLines(lines)
  );

  return db.transaction(async (tx) => {
    if (!(await claimCheckout(tx, session))) return null;

    const {
      subtotalCents,
      discountCents,
      shippingCents,
      taxCents,
      storeCreditCents,
      giftCardCents,
      loyaltyPointsCents,
      loyaltyPointsRedeemed,
      totalCents,
      appliedDiscounts,
      primaryCouponCode,
      giftCardId,
    } = totals;

    const effectiveProvider =
      paymentProvider ?? session.paymentProvider ?? null;
    const initialStatus =
      effectiveProvider === 'manual' ? 'pending_payment' : 'pending';
    const { shippingOption } = parseCheckoutSessionFields(session);
    const pickupLocationId = shippingOption?.pickupLocationId ?? null;

    if (inventoryItems.length > 0) {
      await decrementInventory(inventoryItems, tx);
    }

    const [order] = await tx
      .insert(Order)
      .values({
        orderNumber: createReferenceNumber('ORD'),
        checkoutSessionId,
        customerId: session.customerId ?? null,
        email: session.email ?? '',
        status: initialStatus,
        currency: cart.currency,
        subtotalCents,
        shippingCents,
        taxCents,
        discountCents,
        storeCreditCents,
        giftCardCents,
        loyaltyPointsCents,
        totalCents,
        shippingAddressJson: session.shippingAddressJson ?? '{}',
        billingAddressJson: session.billingAddressJson ?? null,
        paymentProvider: effectiveProvider,
        paymentIntentId: paymentIntentId ?? null,
        pickupLocationId,
        couponCode: primaryCouponCode ?? session.couponCode ?? null,
        vatId: session.vatId ?? null,
        taxExempt: session.taxExempt ?? false,
        salesChannelId: session.salesChannelId ?? null,
      })
      .returning();

    if (appliedDiscounts.length > 0) {
      await persistOrderDiscounts(order.id, appliedDiscounts, tx);
    }

    if (storeCreditCents > 0 && session.customerId) {
      await redeemStoreCredit(
        session.customerId,
        {
          amountCents: storeCreditCents,
          reason: 'Checkout redemption',
          referenceType: 'order',
          referenceId: order.id,
        },
        tx
      );
    }

    if (giftCardCents > 0 && giftCardId) {
      await redeemGiftCard(
        giftCardId,
        { amountCents: giftCardCents, orderId: order.id },
        tx
      );
    }

    if (
      loyaltyPointsCents > 0 &&
      loyaltyPointsRedeemed > 0 &&
      session.customerId
    ) {
      await redeemLoyaltyPoints(
        session.customerId,
        {
          points: loyaltyPointsRedeemed,
          reason: 'Checkout redemption',
          referenceType: 'order',
          referenceId: order.id,
        },
        tx
      );
    }

    // Create OrderLine rows from cart lines
    for (const line of lines) {
      const lineTotalCents = cartLineTotal(line);
      await tx.insert(OrderLine).values({
        orderId: order.id,
        variantId: line.variantId ?? null,
        title: line.titleSnapshot,
        sku: line.variant?.sku ?? null,
        quantity: line.quantity,
        priceCents: line.priceCentsSnapshot,
        totalCents: lineTotalCents,
      });
    }

    return order;
  });
}

/**
 * Attach a Stripe PaymentIntent id to a placed order.
 *
 * @param {string} orderId
 * @param {string} paymentIntentId
 * @returns {Promise<object>}
 */
export async function attachPaymentIntent(orderId, paymentIntentId) {
  return oneRow(
    await db
      .update(Order)
      .set({ paymentIntentId })
      .where(eq(Order.id, orderId))
      .returning(),
    'Order not found'
  );
}
