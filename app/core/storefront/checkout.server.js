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

  if (!session) {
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
    return { error: err.message };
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
    if (err.message === 'CART_CURRENCY_DISABLED') {
      return {
        error:
          'Your cart is in a currency this shop no longer accepts. Choose another currency to continue.',
      };
    }
    return handleError(err, {
      source: 'storefront.checkout.placeOrder',
      userMessage:
        'Payment setup failed. Your order may have been placed — please contact support.',
    });
  }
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
