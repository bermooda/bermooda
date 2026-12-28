// app/core/checkout/api-update.server.js
// Checkout session updates from the public API. The caller chooses among what
// the shop offers; prices, tax exemption and whose balance is spent are the
// shop's to decide.

import {
  normalizeAddressForSession,
  parseAddressJson,
} from '#/core/address-validation/index.server.js';
import {
  getCheckoutSession,
  updateCheckoutSession,
} from '#/core/checkout/pipeline.server.js';
import { parseCheckoutSessionFields } from '#/core/checkout/session.server.js';
import { resolveShippingOption } from '#/core/shipping/index.server.js';
import { authorizeApiCustomer } from '#/core/storefront/api-customer.server.js';

/** Fields stored as sent. */
const PLAIN_FIELDS = [
  'email',
  'vatId',
  'couponCode',
  'paymentProvider',
  'giftCardCode',
];
const TENDER_FIELDS = ['storeCreditCents', 'loyaltyPointsCents'];

/**
 * @param {string} code
 * @param {string} message
 */
function invalidUpdate(code, message) {
  return Object.assign(new Error(message), { code, status: 422 });
}

/**
 * Parse a `*Json` field (a JSON string, or the object itself).
 *
 * @param {unknown} value
 * @param {string} field
 * @returns {object | null} null when the field is empty
 */
function parseJsonField(value, field) {
  if (!value) return null;
  const parsed = parseAddressJson(value);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw invalidUpdate('INVALID_FIELD', `${field} must be a JSON object`);
  }
  return parsed;
}

/**
 * The shipping option to store: the shop's current quote for the requested
 * option, or for the stored one when only the address changes. Undefined
 * leaves the stored option as it is.
 *
 * @param {object} session
 * @param {object} body
 * @param {object | null | undefined} newAddress
 * @returns {Promise<string | null | undefined>}
 */
async function resolveShippingOptionJson(session, body, newAddress) {
  const stored = parseCheckoutSessionFields(session);
  const requested = parseJsonField(
    body.shippingOptionJson,
    'shippingOptionJson'
  );
  if (!requested && body.shippingOptionJson !== undefined) return null;

  const optionId = requested ? requested.id : stored.shippingOption?.id;
  if (!requested && (newAddress === undefined || !optionId)) return undefined;

  const shippingAddress =
    newAddress === undefined ? stored.shippingAddress : newAddress;
  if (!shippingAddress) {
    if (!requested) return null;
    throw invalidUpdate(
      'MISSING_SHIPPING_ADDRESS',
      'A shipping option needs a shipping address'
    );
  }

  const { option } = await resolveShippingOption({
    cart: session.cart,
    shippingAddress,
    optionId,
  });
  if (requested && !option) {
    throw invalidUpdate(
      'SHIPPING_OPTION_UNAVAILABLE',
      'The shipping option is not available for this address'
    );
  }
  return option ? JSON.stringify(option) : null;
}

/**
 * Update a checkout session from a public API request body.
 *
 * @param {Request} request
 * @param {string} sessionId
 * @param {Record<string, any>} body
 * @returns {Promise<object>} updated session with `totals`
 */
export async function updateCheckoutSessionFromApi(request, sessionId, body) {
  const session = await getCheckoutSession(sessionId);
  if (!session) {
    throw new Error('CHECKOUT_SESSION_NOT_FOUND');
  }

  /** @type {Record<string, unknown>} */
  const data = {};
  for (const field of PLAIN_FIELDS) {
    if (body[field] !== undefined) data[field] = body[field];
  }

  let shippingAddress;
  if (body.shippingAddressJson !== undefined) {
    const address = parseJsonField(
      body.shippingAddressJson,
      'shippingAddressJson'
    );
    shippingAddress = address
      ? (await normalizeAddressForSession(address)).normalizedAddr
      : null;
    data.shippingAddressJson = address ? JSON.stringify(shippingAddress) : null;
  }

  if (body.billingAddressJson !== undefined) {
    const address = parseJsonField(
      body.billingAddressJson,
      'billingAddressJson'
    );
    data.billingAddressJson = address ? JSON.stringify(address) : null;
  }

  const shippingOptionJson = await resolveShippingOptionJson(
    session,
    body,
    shippingAddress
  );
  if (shippingOptionJson !== undefined) {
    data.shippingOptionJson = shippingOptionJson;
  }

  for (const field of TENDER_FIELDS) {
    const cents = body[field];
    if (cents === undefined) continue;
    if (!Number.isInteger(cents) || cents < 0) {
      throw invalidUpdate(
        'INVALID_FIELD',
        `${field} must be a non-negative integer`
      );
    }
    // Spends the session's customer's balance.
    if (cents > 0) await authorizeApiCustomer(request, session.customerId);
    data[field] = cents;
  }

  return updateCheckoutSession(sessionId, data, {
    requireComplete: Boolean(
      body.shippingAddressJson &&
      body.shippingOptionJson &&
      body.paymentProvider
    ),
  });
}
