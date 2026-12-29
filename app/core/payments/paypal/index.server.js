// app/core/payments/paypal/index.server.js
// PayPal payment provider adapter (Orders API v2).

import logger from '#/utils/logger.server.js';
import db from '#/libs/db/index.server.js';
import { summarizeCartLines } from '#/core/cart/lines/index.js';
import { centsToMajorUnitString } from '#/core/currency/format.js';
import { isAwaitingPayment } from '#/core/orders/payment-status.js';

const log = logger.child({ provider: 'paypal' });

const PAYPAL_CLIENT_ID = process.env.PAYPAL_CLIENT_ID;
const PAYPAL_CLIENT_SECRET = process.env.PAYPAL_CLIENT_SECRET;
const PAYPAL_WEBHOOK_ID = process.env.PAYPAL_WEBHOOK_ID;
const PAYPAL_API_BASE =
  process.env.PAYPAL_API_BASE ?? 'https://api-m.sandbox.paypal.com';

const REQUEST_TIMEOUT_MS = 15_000;

/**
 * Whether PayPal can take payments: API credentials, and the id of the webhook
 * that reports approvals and captures. Without the webhook no payment would
 * ever be captured.
 *
 * @returns {boolean}
 */
export function isPaypalConfigured() {
  return Boolean(PAYPAL_CLIENT_ID && PAYPAL_CLIENT_SECRET && PAYPAL_WEBHOOK_ID);
}

let _accessToken = null;
let _tokenExpiresAt = 0;

async function getAccessToken() {
  if (_accessToken && Date.now() < _tokenExpiresAt) {
    return _accessToken;
  }

  if (!PAYPAL_CLIENT_ID || !PAYPAL_CLIENT_SECRET) {
    throw new Error('PAYPAL_NOT_CONFIGURED');
  }

  const credentials = Buffer.from(
    `${PAYPAL_CLIENT_ID}:${PAYPAL_CLIENT_SECRET}`
  ).toString('base64');

  const response = await fetch(`${PAYPAL_API_BASE}/v1/oauth2/token`, {
    method: 'POST',
    headers: {
      'Authorization': `Basic ${credentials}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: 'grant_type=client_credentials',
  });

  if (!response.ok) {
    const body = await response.text();
    log.error({ status: response.status, body }, 'PayPal token request failed');
    throw new Error('PAYPAL_AUTH_FAILED');
  }

  const data = await response.json();
  _accessToken = data.access_token;
  _tokenExpiresAt = Date.now() + (data.expires_in - 60) * 1000;
  return _accessToken;
}

/**
 * Call the PayPal REST API with the shop's access token.
 *
 * @param {string} path
 * @param {{ method?: string, headers?: Record<string, string>, body?: string }} [init]
 * @returns {Promise<{ ok: boolean, status: number, data: any }>}
 */
async function paypalRequest(path, { method = 'GET', headers, body } = {}) {
  const token = await getAccessToken();
  const response = await fetch(`${PAYPAL_API_BASE}${path}`, {
    method,
    headers: {
      'Authorization': `Bearer ${token}`,
      'Content-Type': 'application/json',
      ...headers,
    },
    body,
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  const data = await response.json().catch(() => null);
  return { ok: response.ok, status: response.status, data };
}

/**
 * The domain result of a completed PayPal capture. Refunds need the capture id.
 *
 * @param {any} capture
 * @param {string} [orderId]
 */
function captureSucceeded(capture, orderId = capture.custom_id) {
  const { value, currency_code: currency } = capture.amount ?? {};
  return {
    type: 'payment.succeeded',
    orderId,
    ...(value && currency
      ? { amount: Math.round(parseFloat(value) * 100), currency }
      : {}),
    paymentIntentId: capture.id,
  };
}

/**
 * Capture a PayPal order the shopper approved: approval alone moves no money.
 * Safe to repeat (PayPal delivers webhooks at least once): the request id
 * makes PayPal answer a repeated capture with the first one's result.
 *
 * @param {any} paypalOrder the webhook's `resource`
 */
async function captureApprovedOrder(paypalOrder) {
  const orderId = paypalOrder.purchase_units?.[0]?.custom_id;
  const order = orderId
    ? await db.query.order.findFirst({
        where: { id: orderId },
        columns: { status: true },
      })
    : null;

  // Don't take money for an order that was cancelled or paid in the meantime.
  if (!order || !isAwaitingPayment(order.status)) {
    log.warn(
      { orderId, paypalOrderId: paypalOrder.id, status: order?.status },
      'PayPal approval ignored: the order does not await payment'
    );
    return { type: 'payment.other' };
  }

  const path = `/v2/checkout/orders/${encodeURIComponent(paypalOrder.id)}`;
  let result = await paypalRequest(`${path}/capture`, {
    method: 'POST',
    headers: {
      'PayPal-Request-Id': `capture-${paypalOrder.id}`,
      'Prefer': 'return=representation',
    },
  });

  const issue = result.data?.details?.[0]?.issue;
  if (!result.ok && issue === 'ORDER_ALREADY_CAPTURED') {
    result = await paypalRequest(path);
  }

  // The shopper has left PayPal's checkout and can't pick another card.
  if (!result.ok && issue === 'INSTRUMENT_DECLINED') {
    log.warn({ orderId, paypalOrderId: paypalOrder.id }, 'PayPal declined');
    return { type: 'payment.failed', orderId };
  }

  const capture = result.data?.purchase_units?.[0]?.payments?.captures?.[0];
  if (!result.ok || !capture) {
    log.error(
      { orderId, paypalOrderId: paypalOrder.id, status: result.status, issue },
      'PayPal capture failed'
    );
    throw new Error('PAYPAL_CAPTURE_FAILED');
  }

  log.info(
    { orderId, captureId: capture.id, status: capture.status },
    'PayPal order captured'
  );

  if (capture.status === 'COMPLETED') return captureSucceeded(capture, orderId);
  if (capture.status === 'DECLINED' || capture.status === 'FAILED') {
    return { type: 'payment.failed', orderId };
  }
  // PENDING: PAYMENT.CAPTURE.COMPLETED or .DENIED reports the outcome.
  return { type: 'payment.other' };
}

/**
 * PayPal payment provider adapter.
 */
export const paypalProvider = {
  name: 'PayPal',
  requiresRedirect: true,

  /**
   * @param {{ cart?: object, orderId?: string, amountCents?: number, currency?: string, successUrl: string, cancelUrl: string }} params
   * @returns {Promise<{ id: string, url: string }>}
   */
  async createCheckoutSession({
    cart,
    orderId,
    amountCents,
    currency,
    successUrl,
    cancelUrl,
  }) {
    const totalCents =
      amountCents ?? summarizeCartLines(cart?.lines).subtotalCents;

    if (!PAYPAL_CLIENT_ID || !PAYPAL_CLIENT_SECRET) {
      if (process.env.NODE_ENV === 'production') {
        throw new Error('PAYPAL_NOT_CONFIGURED');
      }
      log.warn('PayPal credentials missing — returning dev fallback session');
      return {
        id: `paypal_dev_${orderId ?? 'unknown'}`,
        url: successUrl,
      };
    }

    const token = await getAccessToken();
    const currencyCode = (currency ?? cart?.currency ?? 'USD').toUpperCase();
    const value = centsToMajorUnitString(totalCents, currencyCode);

    const response = await fetch(`${PAYPAL_API_BASE}/v2/checkout/orders`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        intent: 'CAPTURE',
        purchase_units: [
          {
            amount: { currency_code: currencyCode, value },
            custom_id: orderId ?? undefined,
          },
        ],
        application_context: {
          return_url: successUrl,
          cancel_url: cancelUrl,
          brand_name: 'Bermooda',
          user_action: 'PAY_NOW',
        },
      }),
    });

    if (!response.ok) {
      const body = await response.text();
      log.error(
        { status: response.status, body },
        'PayPal order creation failed'
      );
      throw new Error('PAYPAL_ORDER_FAILED');
    }

    const order = await response.json();
    const approveLink = (order.links ?? []).find((l) => l.rel === 'approve');

    log.info(
      { orderId: order.id, bermoodaOrderId: orderId, amountCents: totalCents },
      'PayPal order created'
    );

    return {
      id: order.id,
      url: approveLink?.href ?? successUrl,
    };
  },

  /**
   * Verify a webhook with PayPal's verify-webhook-signature API. Rejects every
   * webhook when `PAYPAL_WEBHOOK_ID` or the API credentials are missing.
   *
   * @param {Request} request
   * @returns {Promise<{ event: object, rawBody: string }>}
   */
  async verifyWebhook(request) {
    const rawBody = await request.text();
    let event;
    try {
      event = JSON.parse(rawBody);
    } catch {
      throw new Error('Invalid PayPal webhook payload');
    }

    if (!event?.id || !event?.event_type) {
      throw new Error('Invalid PayPal webhook payload');
    }

    if (!isPaypalConfigured()) {
      throw new Error('PAYPAL_NOT_CONFIGURED');
    }

    const signature = {
      auth_algo: request.headers.get('paypal-auth-algo'),
      cert_url: request.headers.get('paypal-cert-url'),
      transmission_id: request.headers.get('paypal-transmission-id'),
      transmission_sig: request.headers.get('paypal-transmission-sig'),
      transmission_time: request.headers.get('paypal-transmission-time'),
      webhook_id: PAYPAL_WEBHOOK_ID,
    };
    if (Object.values(signature).some((value) => !value)) {
      throw new Error('Missing PayPal signature headers');
    }

    // The signature covers the exact bytes PayPal sent, so the event goes in
    // as received instead of parsed and serialized again.
    const fields = JSON.stringify(signature).slice(0, -1);
    const { ok, status, data } = await paypalRequest(
      '/v1/notifications/verify-webhook-signature',
      { method: 'POST', body: `${fields},"webhook_event":${rawBody}}` }
    );
    if (!ok || data?.verification_status !== 'SUCCESS') {
      log.warn(
        { eventId: event.id, status, result: data?.verification_status },
        'PayPal webhook signature rejected'
      );
      throw new Error('PAYPAL_SIGNATURE_INVALID');
    }

    log.info(
      { eventId: event.id, type: event.event_type },
      'PayPal webhook verified'
    );
    return { event, rawBody };
  },

  /**
   * @param {object} event
   * @returns {Promise<{ type: string, orderId?: string, amount?: number, currency?: string, paymentIntentId?: string }>}
   */
  async handleWebhookEvent(event) {
    switch (event.event_type) {
      case 'CHECKOUT.ORDER.APPROVED':
        return captureApprovedOrder(event.resource ?? {});

      case 'PAYMENT.CAPTURE.COMPLETED':
        return captureSucceeded(event.resource ?? {});

      case 'CHECKOUT.ORDER.CANCELLED':
      case 'PAYMENT.CAPTURE.DECLINED':
      case 'PAYMENT.CAPTURE.DENIED': {
        const resource = event.resource ?? {};
        const orderId =
          resource.custom_id ?? resource.purchase_units?.[0]?.custom_id;
        return { type: 'payment.failed', orderId };
      }

      default:
        log.info({ type: event.event_type }, 'Unhandled PayPal event type');
        return { type: 'payment.other' };
    }
  },

  /**
   * @param {{ paymentIntentId: string, amountCents: number, currency?: string, idempotencyKey?: string }} params
   */
  async createRefund({
    paymentIntentId,
    amountCents,
    currency,
    idempotencyKey,
  }) {
    // Without a token no refund is asked for: a refusal, not an unknown outcome.
    const token = await getAccessToken().catch((err) => {
      throw Object.assign(err, { status: 401 });
    });
    const currencyCode = (currency ?? 'USD').toUpperCase();
    const response = await fetch(
      `${PAYPAL_API_BASE}/v2/payments/captures/${paymentIntentId}/refund`,
      {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json',
          ...(idempotencyKey ? { 'PayPal-Request-Id': idempotencyKey } : {}),
        },
        body: JSON.stringify({
          amount: {
            value: centsToMajorUnitString(amountCents, currencyCode),
            currency_code: currencyCode,
          },
        }),
      }
    );

    if (!response.ok) {
      const body = await response.text();
      log.error({ status: response.status, body }, 'PayPal refund failed');
      throw Object.assign(new Error('PAYPAL_REFUND_FAILED'), {
        status: response.status,
      });
    }

    const refund = await response.json();
    return { refundId: refund.id, status: refund.status ?? 'succeeded' };
  },
};
