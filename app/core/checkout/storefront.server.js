// Storefront checkout orchestration — shared by the /checkout route.

import {
  normalizeAddressForSession,
  parseAddressInput,
} from '#/core/address-validation/index.server.js';
import {
  buildComputeTotalsParams,
  getCheckoutSession,
  parseCheckoutSessionFields,
  normaliseCheckoutSessionForDisplay,
  updateCheckoutSession,
} from '#/core/checkout/index.server.js';
import { computeTotals } from '#/core/checkout/totals.server.js';
import { getRequestCurrency } from '#/core/currency/index.server.js';
import { getRequestLocale } from '#/core/i18n/index.server.js';
import { getCustomerLoyaltySummary } from '#/core/loyalty/index.server.js';
import {
  orderConfirmationPath,
  orderConfirmationPathWithKey,
} from '#/core/orders/access.server.js';
import { attachPaymentIntent, placeOrder } from '#/core/orders/place.server.js';
import {
  createPaymentIntent,
  createPaymentSession,
  getProvider as getPaymentProvider,
  listProvidersWithDetails,
} from '#/core/payments/index.server.js';
import {
  getAllQuotes,
  resolveShippingOption,
} from '#/core/shipping/index.server.js';
import { getCustomerStoreCreditSummary } from '#/core/store-credit/index.server.js';
import { getSlotBlocksMap } from '#/core/themes/index.server.js';

/**
 * The customer whose store credit and loyalty points this checkout may show
 * and spend: the signed-in one, when the session is theirs or nobody's yet. A
 * session that names a customer does not prove the shopper is that customer.
 *
 * @param {object|null|undefined} session
 * @param {string|undefined} customerId the signed-in customer
 * @returns {string|undefined}
 */
function resolveTenderCustomerId(session, customerId) {
  const sessionCustomerId = session?.customerId ?? customerId;
  return customerId && sessionCustomerId === customerId
    ? customerId
    : undefined;
}

/**
 * Parse the checkout form. `taxExempt` is not a form field: shoppers cannot
 * exempt themselves.
 *
 * @param {Record<string, unknown>} rawData
 * @param {{ session?: object|null, customerId?: string }} context
 */
export function buildCheckoutPayload(rawData, { session, customerId }) {
  const addr = parseAddressInput(rawData);

  const useStoreCredit =
    rawData.useStoreCredit === 'on' || rawData.useStoreCredit === 'true';
  const useLoyalty =
    rawData.useLoyalty === 'on' || rawData.useLoyalty === 'true';

  return {
    addr,
    email: rawData.email?.toString().trim() || session?.email || null,
    vatId: rawData.vatId?.toString().trim() || null,
    couponCode: rawData.couponCode?.toString().trim().toUpperCase() || null,
    shippingOptionId: rawData.shippingOptionId?.toString() || null,
    paymentProvider: rawData.paymentProvider?.toString() || 'stripe',
    giftCardCode: rawData.giftCardCode?.toString().trim().toUpperCase() || null,
    useStoreCredit,
    useLoyalty,
    tenderCustomerId: resolveTenderCustomerId(session, customerId),
  };
}

async function loadTenderBalances(customerId) {
  if (!customerId) {
    return { isLoggedIn: false };
  }

  const [storeCredit, loyalty] = await Promise.all([
    getCustomerStoreCreditSummary(customerId),
    getCustomerLoyaltySummary(customerId),
  ]);

  return {
    isLoggedIn: true,
    storeCreditBalanceCents: storeCredit.balance,
    loyaltyBalance: loyalty.balance,
    loyaltyEnabled: loyalty.enabled,
    loyaltyValueCents: loyalty.valueCents,
  };
}

async function resolveTenderAmounts(payload) {
  let storeCreditCents = 0;
  let loyaltyPointsCents = 0;

  if (payload.tenderCustomerId && payload.useStoreCredit) {
    const storeCredit = await getCustomerStoreCreditSummary(
      payload.tenderCustomerId
    );
    storeCreditCents = storeCredit.balance;
  }

  if (payload.tenderCustomerId && payload.useLoyalty) {
    const loyalty = await getCustomerLoyaltySummary(payload.tenderCustomerId);
    loyaltyPointsCents = loyalty.valueCents;
  }

  return { storeCreditCents, loyaltyPointsCents };
}

/**
 * @param {ReturnType<typeof buildCheckoutPayload>} payload
 * @param {object} session
 */
export async function buildSessionUpdateData(payload, session) {
  const { normalizedAddr, hasAddress } = await normalizeAddressForSession(
    payload.addr
  );

  // Always the current quote for this address: an option stored for an earlier
  // address (or price) is dropped when the shop no longer offers it.
  let shippingOptionJson;
  const optionId =
    payload.shippingOptionId ??
    parseCheckoutSessionFields(session).shippingOption?.id;
  if (optionId && hasAddress && session?.cart) {
    const { option } = await resolveShippingOption({
      cart: session.cart,
      shippingAddress: normalizedAddr,
      optionId,
    });
    shippingOptionJson = option ? JSON.stringify(option) : null;
  }

  const { storeCreditCents, loyaltyPointsCents } =
    await resolveTenderAmounts(payload);

  return {
    shippingAddressJson: hasAddress
      ? JSON.stringify(normalizedAddr)
      : undefined,
    billingAddressJson: null,
    email: payload.email,
    vatId: payload.vatId,
    couponCode: payload.couponCode,
    shippingOptionJson,
    paymentProvider: payload.paymentProvider,
    giftCardCode: payload.giftCardCode,
    storeCreditCents,
    loyaltyPointsCents,
    normalizedAddr,
    hasAddress,
  };
}

/**
 * @param {Request} request
 * @param {object} session
 * @param {object} cart
 * @param {string|undefined} customerId
 */
export async function loadCheckoutDisplayData(
  request,
  session,
  cart,
  customerId
) {
  const locale = await getRequestLocale(request);
  const { shippingAddress } = parseCheckoutSessionFields(session);
  const checkoutCart = session?.cart ?? cart;
  // Totals are computed in the cart's currency, so display them in it too.
  const currency =
    checkoutCart?.currency ?? (await getRequestCurrency(request));
  const tenderCustomerId = resolveTenderCustomerId(session, customerId);

  const [shippingQuotes, paymentProviders, totals, tenderBalances, slotBlocks] =
    await Promise.all([
      shippingAddress
        ? getAllQuotes({ cart: checkoutCart, shippingAddress })
        : Promise.resolve([]),
      Promise.resolve(listProvidersWithDetails()),
      computeTotals({
        ...buildComputeTotalsParams(session, checkoutCart),
        ...(tenderCustomerId
          ? {}
          : { storeCreditCents: 0, loyaltyPointsCents: 0 }),
      }),
      loadTenderBalances(tenderCustomerId),
      getSlotBlocksMap(['checkout.afterPayment']),
    ]);

  return {
    session: normaliseCheckoutSessionForDisplay(session),
    cart,
    shippingQuotes,
    paymentProviders,
    totals,
    tenderBalances,
    locale,
    currency,
    slotBlocks,
    stripePublishableKey: process.env.STRIPE_PUBLIC_KEY ?? null,
  };
}

/**
 * Persist checkout session fields required before placing an order.
 *
 * @param {string} sessionId
 * @param {Awaited<ReturnType<typeof buildSessionUpdateData>>} updateData
 */
export async function persistCheckoutSessionForPlaceOrder(
  sessionId,
  updateData
) {
  await updateCheckoutSession(
    sessionId,
    {
      shippingAddressJson: updateData.shippingAddressJson,
      billingAddressJson: updateData.billingAddressJson,
      email: updateData.email,
      vatId: updateData.vatId,
      couponCode: updateData.couponCode,
      shippingOptionJson: updateData.shippingOptionJson,
      paymentProvider: updateData.paymentProvider,
      giftCardCode: updateData.giftCardCode,
      storeCreditCents: updateData.storeCreditCents,
      loyaltyPointsCents: updateData.loyaltyPointsCents,
    },
    { requireComplete: true }
  );
}

/** Order statuses that wait for the shopper to pay. */
const AWAITING_PAYMENT = new Set(['pending', 'pending_payment']);

/**
 * Place order and resolve payment redirect / inline element payload. `order`
 * is the placed order, for the confirmation page's access cookie.
 *
 * @param {{
 *   sessionId: string,
 *   session: object,
 *   payload: ReturnType<typeof buildCheckoutPayload>,
 *   request: Request,
 * }} input
 */
export async function resolveCheckoutPlaceOrderResult({
  sessionId,
  session,
  payload,
  request,
}) {
  const refreshedSession = await getCheckoutSession(sessionId);
  const cartSnapshot = refreshedSession?.cart ?? session.cart;

  const order = await placeOrder(sessionId, {
    paymentProvider:
      refreshedSession?.paymentProvider ?? payload.paymentProvider,
  });

  const origin = new URL(request.url).origin;
  const confirmationUrl = `${origin}${orderConfirmationPath(order)}`;
  const providerId = order.paymentProvider ?? 'stripe';

  // A repeated submit gets the order the first one placed. Pay for it only
  // while it still waits for that.
  if (order.status === 'cancelled') throw new Error('ORDER_CANCELLED');
  if (
    providerId === 'manual' ||
    order.totalCents <= 0 ||
    !AWAITING_PAYMENT.has(order.status)
  ) {
    return { type: 'redirect', order, url: confirmationUrl };
  }

  if (providerId === 'stripe_element') {
    const intent = await createPaymentIntent(providerId, {
      amountCents: order.totalCents,
      currency: order.currency,
      orderId: order.id,
    });

    await attachPaymentIntent(order.id, intent.paymentIntentId);

    return {
      type: 'payment-element',
      order,
      paymentElement: {
        clientSecret: intent.clientSecret,
        orderNumber: order.orderNumber,
        thankYouPath: orderConfirmationPathWithKey(order),
        publishableKey: process.env.STRIPE_PUBLIC_KEY ?? null,
      },
    };
  }

  const paymentSession = await createPaymentSession(providerId, {
    cart: cartSnapshot,
    orderId: order.id,
    amountCents: order.totalCents,
    currency: order.currency,
    successUrl: `${origin}${orderConfirmationPathWithKey(order)}`,
    cancelUrl: `${origin}/checkout`,
  });

  const provider = getPaymentProvider(providerId);
  if (provider.requiresRedirect === false || paymentSession.manual) {
    return { type: 'redirect', order, url: confirmationUrl };
  }

  return { type: 'redirect', order, url: paymentSession.url };
}
