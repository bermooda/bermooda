// app/core/orders/access.server.js
// Who may see an order's confirmation page: the browser that placed it (a
// cookie), whoever follows the payment provider's return link (`?key=`), and
// the signed-in customer it belongs to. Order numbers are easy to guess, so
// knowing one proves nothing.

import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

import { readCookie, serializeCookie } from '#/utils/cookies/index.server.js';
import { getCustomerSession } from '#/libs/auth/customer/index.server.js';

const ORDER_ACCESS_COOKIE = 'order_access';
const ORDER_ACCESS_MAX_AGE = 30 * 24 * 60 * 60; // 30 days
const ORDER_ACCESS_PARAM = 'key';

// Without BETTER_AUTH_SECRET (local development) keys last until a restart.
const FALLBACK_SECRET = randomBytes(32);

/** @typedef {{ id: string, orderNumber: string, customerId?: string | null }} OrderRef */

/**
 * @param {OrderRef} order
 * @returns {string}
 */
function orderAccessKey(order) {
  return createHmac('sha256', process.env.BETTER_AUTH_SECRET || FALLBACK_SECRET)
    .update(`order-access:${order.id}`)
    .digest('base64url');
}

/**
 * @param {OrderRef} order
 * @param {string | null} key
 * @returns {boolean}
 */
function isOrderAccessKey(order, key) {
  if (!key) return false;
  const given = Buffer.from(key);
  const expected = Buffer.from(orderAccessKey(order));
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/**
 * @param {OrderRef} order
 * @returns {string}
 */
export function orderConfirmationPath(order) {
  return `/thank-you/${order.orderNumber}`;
}

/**
 * The confirmation path with the order's key, for links that may open in
 * another browser than the one that placed the order (a bank's app returning
 * to the shop).
 *
 * @param {OrderRef} order
 * @returns {string}
 */
export function orderConfirmationPathWithKey(order) {
  return `${orderConfirmationPath(order)}?${ORDER_ACCESS_PARAM}=${orderAccessKey(order)}`;
}

/**
 * Let this browser open the order's confirmation page. The cookie is limited
 * to that page's path, so orders don't replace each other's.
 *
 * @param {Headers} headers
 * @param {OrderRef} order
 */
export function appendOrderAccessCookie(headers, order) {
  headers.append(
    'Set-Cookie',
    serializeCookie(ORDER_ACCESS_COOKIE, orderAccessKey(order), {
      httpOnly: true,
      maxAge: ORDER_ACCESS_MAX_AGE,
      path: orderConfirmationPath(order),
    })
  );
}

/**
 * Whether a request may see an order's confirmation page.
 *
 * @param {Request} request
 * @param {OrderRef} order
 * @returns {Promise<boolean>}
 */
export async function canViewOrderConfirmation(request, order) {
  const key = new URL(request.url).searchParams.get(ORDER_ACCESS_PARAM);
  if (
    isOrderAccessKey(order, readCookie(request, ORDER_ACCESS_COOKIE)) ||
    isOrderAccessKey(order, key)
  ) {
    return true;
  }
  if (!order.customerId) return false;

  const session = await getCustomerSession(request);
  return session?.user?.id === order.customerId;
}
