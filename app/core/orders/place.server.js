// app/core/orders/place.server.js
// Transactional order placement from checkout.

import { eq } from 'drizzle-orm';

import logger from '#/utils/logger.server.js';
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
import { CHECKOUT_STEP } from '#/core/checkout/session.js';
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

/**
 * Transactionally place an order from a CheckoutSession that the checkout
 * form has saved (step `CHECKOUT_STEP`).
 *
 * Tax is recomputed from the session's shippingAddressJson + the checkout
 * totals engine (W0-2 fix — replaces the previous taxCents = 0 stub).
 *
 * All DB writes occur in a single transaction. After commit:
 * - Inventory is decremented
 * - Cart is cleared
 * - CheckoutSession is marked completed
 * - 'order.created' event is emitted
 *
 * @param {string} checkoutSessionId
 * @param {{ paymentProvider?: string, paymentIntentId?: string }} options
 * @returns {Promise<object>} created Order with lines
 */
export async function placeOrder(
  checkoutSessionId,
  { paymentProvider, paymentIntentId } = {}
) {
  const preSession = await db.query.checkoutSession.findFirst({
    where: { id: checkoutSessionId },
    with: { cart: { with: CHECKOUT_CART_WITH } },
  });

  if (!preSession) {
    throw new Error('CHECKOUT_SESSION_NOT_FOUND');
  }

  if (preSession.step !== CHECKOUT_STEP) {
    throw new Error('CHECKOUT_SESSION_NOT_AT_REVIEW');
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

  let createdOrder;

  await db.transaction(async (tx) => {
    // 1. Fetch CheckoutSession with cart + lines
    const session = await tx.query.checkoutSession.findFirst({
      where: { id: checkoutSessionId },
      with: { cart: { with: CHECKOUT_CART_WITH } },
    });

    if (!session) {
      throw new Error('CHECKOUT_SESSION_NOT_FOUND');
    }

    if (session.step !== CHECKOUT_STEP) {
      throw new Error('CHECKOUT_SESSION_NOT_AT_REVIEW');
    }

    const { cart } = session;
    const cartId = cart.id;
    const lines = cart.lines ?? [];

    const orderNumber = 'ORD-' + Date.now();

    const totals = await computeTotals(buildComputeTotalsParams(session, cart));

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

    const inventoryItems = await expandBundleInventoryItems(
      inventoryItemsFromLines(lines)
    );

    if (inventoryItems.length > 0) {
      await decrementInventory(inventoryItems, tx);
    }

    const [order] = await tx
      .insert(Order)
      .values({
        orderNumber,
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

    // 6. Create OrderLine rows from cart lines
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

    // 7. Clear cart
    await tx.delete(CartLine).where(eq(CartLine.cartId, cartId));
    await tx
      .update(Cart)
      .set({
        lockedAt: null,
        expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      })
      .where(eq(Cart.id, cartId));

    // 8. Mark CheckoutSession as completed
    await tx
      .update(CheckoutSession)
      .set({ step: 'completed' })
      .where(eq(CheckoutSession.id, checkoutSessionId));

    createdOrder = order;
  });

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
