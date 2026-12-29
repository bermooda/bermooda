// app/core/checkout/pipeline.server.js
// Single-page checkout session pipeline.

import { and, eq, ne } from 'drizzle-orm';

import db from '#/libs/db/index.server.js';
import { CheckoutSession } from '#/libs/db/schema/index.server.js';
import { lockCart } from '#/core/cart/index.server.js';
import {
  buildComputeTotalsParams,
  CHECKOUT_CART_WITH,
  CHECKOUT_COMPLETED_STEP,
  CHECKOUT_STEP,
} from '#/core/checkout/session.server.js';
import { computeTotals } from '#/core/checkout/totals.server.js';
import { emitBefore } from '#/core/events/index.server.js';
import { queueEmit } from '#/core/events/job.server.js';

// ---------------------------------------------------------------------------
// createCheckoutSession
// ---------------------------------------------------------------------------

/**
 * Create a new CheckoutSession for a cart. Locks the cart.
 * When `salesChannelId` is omitted, copies the channel from the locked cart.
 *
 * @param {string} cartId
 * @param {{ customerId?: string, email?: string, salesChannelId?: string }} [options]
 * @returns {Promise<object>} created CheckoutSession
 */
export async function createCheckoutSession(
  cartId,
  { customerId, email, salesChannelId } = {}
) {
  const cart = await lockCart(cartId);

  const [session] = await db
    .insert(CheckoutSession)
    .values({
      cartId,
      customerId: customerId ?? null,
      email: email ?? null,
      step: CHECKOUT_STEP,
      salesChannelId: salesChannelId ?? cart.salesChannelId ?? null,
    })
    .returning();

  await queueEmit('checkout.started', {
    sessionId: session.id,
    cartId: session.cartId,
    customerId: session.customerId,
    email: session.email,
    salesChannelId: session.salesChannelId,
  });

  return session;
}

/**
 * Create a checkout session from a cart token.
 *
 * @param {string} cartToken
 * @param {{ customerId?: string, email?: string, salesChannelId?: string }} [options]
 * @returns {Promise<object>}
 */
export async function createCheckoutSessionFromCartToken(
  cartToken,
  { customerId, email, salesChannelId } = {}
) {
  const cart = await db.query.cart.findFirst({ where: { token: cartToken } });
  if (!cart) {
    throw Object.assign(new Error('Cart not found'), {
      code: 'CART_NOT_FOUND',
      status: 404,
    });
  }

  return createCheckoutSession(cart.id, { customerId, email, salesChannelId });
}

// ---------------------------------------------------------------------------
// getCheckoutSession
// ---------------------------------------------------------------------------

/**
 * Get a checkout session including its cart and lines.
 *
 * @param {string} sessionId
 * @returns {Promise<object>} CheckoutSession with cart + lines
 */
export async function getCheckoutSession(sessionId) {
  const session = await db.query.checkoutSession.findFirst({
    where: { id: sessionId },
    with: { cart: { with: CHECKOUT_CART_WITH } },
  });
  return session ?? null;
}

/**
 * Attach a logged-in customer to a checkout session when not already linked.
 *
 * @param {string} sessionId
 * @param {string} customerId
 * @returns {Promise<object|null>} updated session or existing session
 */
export async function linkCheckoutCustomer(sessionId, customerId) {
  if (!customerId) return null;

  const session = await db.query.checkoutSession.findFirst({
    where: { id: sessionId },
  });
  if (!session || session.customerId) return session ?? null;

  const [updated] = await db
    .update(CheckoutSession)
    .set({ customerId })
    .where(eq(CheckoutSession.id, sessionId))
    .returning();
  return updated;
}

// ---------------------------------------------------------------------------
// updateCheckoutSession
// ---------------------------------------------------------------------------

/** The checkout placed its order, so its fields are final. */
function checkoutCompleted() {
  return Object.assign(new Error('This checkout is already completed.'), {
    code: 'CHECKOUT_SESSION_COMPLETED',
    status: 409,
  });
}

/**
 * Persist checkout fields for the single-page flow. Throws
 * CHECKOUT_SESSION_COMPLETED once the checkout has placed its order.
 *
 * @param {string} sessionId
 * @param {object} data
 * @param {{ requireComplete?: boolean }} [options]
 * @returns {Promise<object>} updated session with `totals`
 */
export async function updateCheckoutSession(
  sessionId,
  data = {},
  { requireComplete = false } = {}
) {
  const session = await getCheckoutSession(sessionId);
  if (!session) {
    throw new Error('CHECKOUT_SESSION_NOT_FOUND');
  }
  if (session.step === CHECKOUT_COMPLETED_STEP) throw checkoutCompleted();

  if (requireComplete) {
    if (!data.shippingAddressJson) {
      throw new Error('MISSING_SHIPPING_ADDRESS');
    }
    if (!data.shippingOptionJson) {
      throw new Error('MISSING_SHIPPING_OPTION');
    }
    if (!data.paymentProvider) {
      throw new Error('MISSING_PAYMENT_PROVIDER');
    }
  }

  const updateData = {
    step: CHECKOUT_STEP,
    ...(data.shippingAddressJson !== undefined
      ? { shippingAddressJson: data.shippingAddressJson }
      : {}),
    ...(data.billingAddressJson !== undefined
      ? { billingAddressJson: data.billingAddressJson }
      : {}),
    ...(data.shippingOptionJson !== undefined
      ? { shippingOptionJson: data.shippingOptionJson }
      : {}),
    ...(data.email !== undefined ? { email: data.email } : {}),
    ...(data.vatId !== undefined ? { vatId: data.vatId } : {}),
    ...(data.taxExempt !== undefined ? { taxExempt: data.taxExempt } : {}),
    ...(data.couponCode !== undefined ? { couponCode: data.couponCode } : {}),
    ...(data.paymentProvider !== undefined
      ? { paymentProvider: data.paymentProvider }
      : {}),
    ...(data.giftCardCode !== undefined
      ? { giftCardCode: data.giftCardCode }
      : {}),
    ...(data.storeCreditCents !== undefined
      ? { storeCreditCents: data.storeCreditCents }
      : {}),
    ...(data.loyaltyPointsCents !== undefined
      ? { loyaltyPointsCents: data.loyaltyPointsCents }
      : {}),
  };

  let updatedSession = session;

  if (Object.keys(updateData).length > 1) {
    await emitBefore('checkout.advance', {
      sessionId,
      session,
      fromStep: session.step ?? CHECKOUT_STEP,
      toStep: CHECKOUT_STEP,
      stepData: data,
    });

    const updated = await db
      .update(CheckoutSession)
      .set(updateData)
      .where(
        and(
          eq(CheckoutSession.id, sessionId),
          ne(CheckoutSession.step, CHECKOUT_COMPLETED_STEP)
        )
      )
      .returning({ id: CheckoutSession.id });
    if (updated.length === 0) throw checkoutCompleted();
    updatedSession = await getCheckoutSession(sessionId);
  }

  const totals = await computeTotals(
    buildComputeTotalsParams(updatedSession, updatedSession.cart)
  );

  return { ...updatedSession, totals };
}
