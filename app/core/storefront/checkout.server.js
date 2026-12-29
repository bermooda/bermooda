// Storefront checkout and order confirmation pages.

import { redirect } from 'remix/response/redirect';

import { getCartTokenFromRequest } from '#/utils/cart-cookie.server.js';
import {
  appendCheckoutSessionCookie,
  getCheckoutSessionIdFromRequest,
  clearCheckoutSessionCookie,
} from '#/utils/checkout-cookie.server.js';
import { getCustomerSession } from '#/libs/auth/customer/index.server.js';
import { handleError } from '#/libs/error/index.server.js';
import { normalizeAddressForSession } from '#/core/address-validation/index.server.js';
import { getCart } from '#/core/cart/index.server.js';
import {
  buildComputeTotalsParams,
  createCheckoutSession,
  getCheckoutSession,
  linkCheckoutCustomer,
  normaliseCheckoutSessionForDisplay,
  parseCheckoutSessionFields,
  updateCheckoutSession,
} from '#/core/checkout/index.server.js';
import { CHECKOUT_COMPLETED_STEP } from '#/core/checkout/session.js';
import {
  buildCheckoutPayload,
  buildSessionUpdateData,
  loadCheckoutDisplayData,
  persistCheckoutSessionForPlaceOrder,
  resolveCheckoutPlaceOrderResult,
} from '#/core/checkout/storefront.server.js';
import { computeTotals } from '#/core/checkout/totals.server.js';
import {
  appendOrderAccessCookie,
  canViewOrderConfirmation,
} from '#/core/orders/access.server.js';
import { getOrderByOrderNumber } from '#/core/orders/index.server.js';
import { getAllQuotes } from '#/core/shipping/index.server.js';
import { loadStorefrontPageContext } from '#/core/storefront/page-context.server.js';

const BALANCE_CHANGED =
  'Your balance has changed since you opened this page. Check the new total and try again.';

/** What to tell the shopper when an order cannot be placed, by error. */
const PLACE_ORDER_ERRORS = {
  CART_CURRENCY_DISABLED:
    'Your cart is in a currency this shop no longer accepts. Choose another currency to continue.',
  CART_EMPTY:
    'Your cart is empty. If you have just placed this order, check your email for the confirmation.',
  CHECKOUT_CHANGED:
    'Your cart changed while the order was being placed. Check it and try again.',
  CHECKOUT_SESSION_NOT_AT_REVIEW:
    'This order has already been placed. Check your email for the confirmation.',
  ORDER_CANCELLED:
    'This order was cancelled. Add the items to your cart again to order them.',
  INSUFFICIENT_INVENTORY:
    'Some items in your cart are no longer in stock in the quantity you chose. Update your cart and try again.',
  DISCOUNT_MAX_USES_REACHED:
    'A discount on this order has just been used up. Check the new total and try again.',
  GIFT_CARD_INSUFFICIENT_BALANCE: BALANCE_CHANGED,
  GIFT_CARD_INVALID: BALANCE_CHANGED,
  INSUFFICIENT_STORE_CREDIT: BALANCE_CHANGED,
  INSUFFICIENT_LOYALTY_POINTS: BALANCE_CHANGED,
};

/**
 * Checkout page. Creates or resumes the checkout session and appends its
 * cookie to `headers`. Redirects to the cart when it is missing or empty.
 *
 * @param {{ request: Request, headers: Headers }} args
 */
export async function loadCheckoutPage({ request, headers }) {
  const { themeId } = await loadStorefrontPageContext(request);
  const cartToken = getCartTokenFromRequest(request);
  const customerAuth = await getCustomerSession(request);
  const customerId = customerAuth?.user?.id ?? undefined;

  if (!cartToken) return redirect('/cart');

  const cart = await getCart(cartToken);
  if (!cart || !cart.lines?.length) return redirect('/cart');

  let sessionId = getCheckoutSessionIdFromRequest(request);
  let session = sessionId ? await getCheckoutSession(sessionId) : null;

  // A completed checkout keeps its order; what is in the cart now is new.
  if (!session || session.step === CHECKOUT_COMPLETED_STEP) {
    // Channel is copied from the cart by createCheckoutSession when omitted.
    session = await createCheckoutSession(cart.id, {
      customerId: customerId ?? cart.customerId ?? undefined,
      email: customerAuth?.user?.email ?? undefined,
      salesChannelId: cart.salesChannelId ?? undefined,
    });
    sessionId = session.id;
  } else if (customerId && !session.customerId) {
    await linkCheckoutCustomer(sessionId, customerId);
    session = { ...session, customerId };
  }

  const data = await loadCheckoutDisplayData(
    request,
    session,
    cart,
    customerId
  );

  appendCheckoutSessionCookie(headers, sessionId);

  return { themeId, ...data };
}

/**
 * Checkout forms, by `intent`: `update` (save fields, re-quote shipping) and
 * `place-order` (the default), which also lets this browser open the order's
 * confirmation page (a cookie in `headers`).
 *
 * @param {{ request: Request, headers: Headers }} args
 */
export async function checkoutPageAction({ request, headers }) {
  const { themeId } = await loadStorefrontPageContext(request);
  const formData = await request.formData();
  const sessionId = getCheckoutSessionIdFromRequest(request);
  const intent = formData.get('intent')?.toString() ?? 'place-order';
  const rawData = Object.fromEntries(formData);

  if (!sessionId) return redirect('/cart');

  const session = await getCheckoutSession(sessionId);
  if (!session) return redirect('/cart');

  const customerAuth = await getCustomerSession(request);
  const customerId = customerAuth?.user?.id ?? undefined;
  const payload = buildCheckoutPayload(rawData, { session, customerId });

  if (intent === 'update') {
    try {
      const updateData = await buildSessionUpdateData(payload, session);
      const updated = await updateCheckoutSession(sessionId, updateData);
      const { shippingAddress } = parseCheckoutSessionFields(updated);
      const checkoutCart = updated.cart ?? session.cart;

      const [shippingQuotes, totals] = await Promise.all([
        shippingAddress
          ? getAllQuotes({ cart: checkoutCart, shippingAddress })
          : Promise.resolve([]),
        Promise.resolve(
          updated.totals ??
            computeTotals(buildComputeTotalsParams(updated, checkoutCart))
        ),
      ]);

      return {
        intent: 'update',
        session: normaliseCheckoutSessionForDisplay(updated),
        shippingQuotes,
        totals,
      };
    } catch (err) {
      return { error: err.message };
    }
  }

  // Submitted again after it placed its order: go on with that order.
  if (session.step !== CHECKOUT_COMPLETED_STEP) {
    const failure = await saveCheckoutForOrder({ sessionId, session, payload });
    if (failure) return failure;
  }

  try {
    const result = await resolveCheckoutPlaceOrderResult({
      sessionId,
      session,
      payload,
      request,
    });

    appendOrderAccessCookie(headers, result.order);

    if (result.type === 'redirect') {
      return redirect(result.url);
    }

    return {
      themeId,
      paymentElement: result.paymentElement,
    };
  } catch (err) {
    const error = PLACE_ORDER_ERRORS[err.message];
    if (error) return { error };
    return handleError(err, {
      source: 'storefront.checkout.placeOrder',
      userMessage:
        'Payment setup failed. Your order may have been placed — please contact support.',
    });
  }
}

/**
 * Check and save the submitted form before its order is placed.
 *
 * @param {{
 *   sessionId: string,
 *   session: object,
 *   payload: ReturnType<typeof buildCheckoutPayload>,
 * }} args
 * @returns {Promise<object | null>} what to show the shopper when it fails
 */
async function saveCheckoutForOrder({ sessionId, session, payload }) {
  if (!payload.shippingOptionId) {
    return { error: 'Please select a shipping method.' };
  }

  let updateData;
  try {
    updateData = await buildSessionUpdateData(payload, session);
    if (!updateData.hasAddress) {
      return { error: 'Please check your shipping address.' };
    }
    if (!updateData.shippingOptionJson) {
      return {
        error: 'The selected shipping method is no longer available.',
      };
    }

    await normalizeAddressForSession(
      JSON.parse(updateData.shippingAddressJson),
      { strict: true }
    );
  } catch (err) {
    if (err.message === 'Please check your shipping address.') {
      return { error: err.message };
    }
    return handleError(err, {
      source: 'storefront.checkout',
      userMessage: 'Unable to load shipping options. Please try again.',
    });
  }

  try {
    await persistCheckoutSessionForPlaceOrder(sessionId, updateData);
  } catch (err) {
    // Another submit of this checkout just placed the order.
    if (err.code === 'CHECKOUT_SESSION_COMPLETED') return null;
    return { error: err.message };
  }
  return null;
}

/**
 * Order confirmation. Clears the checkout session cookie in `headers`. A 404
 * response when the order does not exist or the visitor may not see it.
 *
 * @param {{ request: Request, params: Record<string, string | undefined>, headers: Headers }} args
 */
export async function loadThankYouPage({ request, params, headers }) {
  const { themeId, locale, currency } =
    await loadStorefrontPageContext(request);
  const order = await getOrderByOrderNumber(params.orderNumber);

  if (!order || !(await canViewOrderConfirmation(request, order))) {
    return new Response('Order not found', { status: 404 });
  }

  clearCheckoutSessionCookie(headers);

  return { order, locale, currency, themeId };
}
