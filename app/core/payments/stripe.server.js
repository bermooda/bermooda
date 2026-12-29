// app/core/payments/stripe.server.js
// Stripe payment provider adapter.

import Stripe from 'stripe';

import { hasExampleValue } from '#/libs/config/environment.server.js';
import logger from '#/utils/logger.server.js';
import { summarizeCartLines } from '#/core/cart/lines/index.js';
import {
  centsToMinorUnits,
  currencyFractionDigits,
  minorUnitsToCents,
} from '#/core/currency/format.js';

const STRIPE_SECRET_KEY = process.env.STRIPE_SECRET_KEY;
// An empty secret, or the public one from .env.example, proves nothing about an
// event's sender: treated as unset, so no event passes `verifyWebhook`.
const STRIPE_WEBHOOK_SECRET = hasExampleValue('STRIPE_WEBHOOK_SECRET')
  ? undefined
  : process.env.STRIPE_WEBHOOK_SECRET || undefined;

/** The refund reasons Stripe's API accepts. */
const STRIPE_REFUND_REASONS = new Set([
  'duplicate',
  'fraudulent',
  'requested_by_customer',
]);

const stripe = new Stripe(STRIPE_SECRET_KEY, {
  apiVersion: '2025-02-24.acacia',
});

const log = logger.child({ provider: 'stripe' });

function buildStripeLineItems(cart, amountCents, currency) {
  const currencyCode = (currency ?? cart?.currency ?? 'USD').toUpperCase();
  const effectiveCurrency = currencyCode.toLowerCase();
  const lineSubtotal = summarizeCartLines(cart?.lines).subtotalCents;
  const chargeAmount = amountCents ?? lineSubtotal;

  // Per-line rounding to non-2-decimal minor units could drift from the
  // order total, so those currencies always charge a single total line.
  if (
    (amountCents != null && amountCents !== lineSubtotal) ||
    currencyFractionDigits(currencyCode) !== 2
  ) {
    return [
      {
        price_data: {
          currency: effectiveCurrency,
          unit_amount: centsToMinorUnits(chargeAmount, currencyCode),
          product_data: { name: 'Order total' },
        },
        quantity: 1,
      },
    ];
  }

  return cart.lines.map((line) => ({
    price_data: {
      currency: effectiveCurrency,
      unit_amount: line.priceCentsSnapshot,
      product_data: {
        name: line.titleSnapshot,
      },
    },
    quantity: line.quantity,
  }));
}

/**
 * The `payment.succeeded` result of a paid Checkout Session. The session names
 * the PaymentIntent refunds need. Under adaptive pricing `amount_total` can be
 * in the shopper's currency; `currency_conversion` then has the shop's.
 *
 * @param {Stripe.Checkout.Session} session
 */
function checkoutSessionSucceeded(session) {
  const amountTotal =
    session.currency_conversion?.amount_total ?? session.amount_total;
  const currency = (
    session.currency_conversion?.source_currency ?? session.currency
  )?.toUpperCase();

  return {
    type: 'payment.succeeded',
    orderId: session.metadata?.orderId,
    ...(currency && amountTotal != null
      ? { amount: minorUnitsToCents(amountTotal, currency), currency }
      : {}),
    paymentIntentId:
      typeof session.payment_intent === 'string'
        ? session.payment_intent
        : session.payment_intent?.id,
  };
}

/**
 * Stripe payment provider adapter.
 *
 * Implements the payment provider interface:
 *   name
 *   createCheckoutSession({ cart?, orderId?, amountCents?, currency?, successUrl, cancelUrl })
 *   verifyWebhook(request)
 *   handleWebhookEvent(event)
 *   createRefund({ paymentIntentId, amountCents, reason, currency })
 *
 * Amounts arrive as stored cents and are converted to Stripe's minor units
 * (zero-decimal currencies such as JPY) before every API call.
 */
export const stripeProvider = {
  name: 'Stripe',
  requiresRedirect: true,
  supportsPaymentElement: true,

  /**
   * Create a Stripe Checkout session.
   * When amountCents is provided (placed order total), charges that exact amount.
   *
   * @param {{ cart?: Object, orderId?: string, amountCents?: number, currency?: string, successUrl: string, cancelUrl: string }} params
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
    const line_items = buildStripeLineItems(cart, amountCents, currency);

    const session = await stripe.checkout.sessions.create({
      mode: 'payment',
      line_items,
      success_url: successUrl,
      cancel_url: cancelUrl,
      ...(orderId ? { metadata: { orderId } } : {}),
    });

    log.info(
      { sessionId: session.id, orderId, amountCents },
      'Stripe checkout session created'
    );

    return { id: session.id, url: session.url };
  },

  /**
   * Verify a Stripe webhook request.
   *
   * @param {Request} request
   * @returns {Promise<{ event: Stripe.Event, rawBody: string }>}
   */
  async verifyWebhook(request) {
    const signature = request.headers.get('stripe-signature');

    if (!signature) {
      throw new Error('Missing stripe-signature header');
    }

    // An empty secret would still produce a valid-looking HMAC.
    if (!STRIPE_WEBHOOK_SECRET) {
      throw new Error('STRIPE_WEBHOOK_SECRET is not set');
    }

    const rawBody = await request.text();

    const event = stripe.webhooks.constructEvent(
      rawBody,
      signature,
      STRIPE_WEBHOOK_SECRET
    );

    log.info(
      { eventId: event.id, type: event.type },
      'Stripe webhook verified'
    );

    return { event, rawBody };
  },

  /**
   * Handle a verified Stripe webhook event.
   *
   * @param {Stripe.Event} event
   * @returns {Promise<{ type: string, orderId?: string, amount?: number, currency?: string, paymentIntentId?: string }>}
   */
  async handleWebhookEvent(event) {
    switch (event.type) {
      case 'payment_intent.succeeded': {
        const intent = event.data.object;
        log.info(
          { intentId: intent.id, amount: intent.amount },
          'payment_intent.succeeded'
        );
        const currency = intent.currency.toUpperCase();
        return {
          type: 'payment.succeeded',
          orderId: intent.metadata?.orderId,
          amount: minorUnitsToCents(intent.amount, currency),
          currency,
          paymentIntentId: intent.id,
        };
      }

      case 'checkout.session.completed': {
        const session = event.data.object;
        log.info(
          {
            sessionId: session.id,
            amount: session.amount_total,
            paymentStatus: session.payment_status,
          },
          'checkout.session.completed'
        );
        // Delayed payment methods (bank debits, vouchers) complete the session
        // before the money arrives; `async_payment_*` reports the outcome.
        if (session.payment_status === 'unpaid') {
          return { type: 'payment.other' };
        }
        return checkoutSessionSucceeded(session);
      }

      case 'checkout.session.async_payment_succeeded': {
        const session = event.data.object;
        log.info({ sessionId: session.id }, event.type);
        return checkoutSessionSucceeded(session);
      }

      case 'checkout.session.async_payment_failed':
      case 'checkout.session.expired': {
        const session = event.data.object;
        log.info({ sessionId: session.id }, event.type);
        return {
          type: 'payment.failed',
          orderId: session.metadata?.orderId,
        };
      }

      default: {
        log.info({ type: event.type }, 'Unhandled Stripe event type');
        return { type: 'payment.other' };
      }
    }
  },

  /**
   * Create a Stripe refund for a payment intent. Stripe takes three reasons;
   * any other goes in the refund's metadata.
   *
   * @param {{ paymentIntentId: string, amountCents: number, reason?: string, currency?: string, idempotencyKey?: string }} params
   * @returns {Promise<{ refundId: string, status: string }>}
   */
  async createRefund({
    paymentIntentId,
    amountCents,
    reason = 'requested_by_customer',
    currency,
    idempotencyKey,
  }) {
    const isStripeReason = STRIPE_REFUND_REASONS.has(reason);
    const refund = await stripe.refunds.create(
      {
        payment_intent: paymentIntentId,
        amount: centsToMinorUnits(amountCents, currency ?? 'USD'),
        reason: isStripeReason ? reason : 'requested_by_customer',
        ...(isStripeReason
          ? {}
          : { metadata: { reason: reason.slice(0, 500) } }),
      },
      ...(idempotencyKey ? [{ idempotencyKey }] : [])
    );

    log.info(
      { refundId: refund.id, status: refund.status },
      'Stripe refund created'
    );

    return { refundId: refund.id, status: refund.status };
  },

  /**
   * Create a PaymentIntent for Stripe Payment Element.
   *
   * @param {{ cart?: object, orderId?: string, amountCents?: number, currency?: string }} params
   * @returns {Promise<{ clientSecret: string, paymentIntentId: string }>}
   */
  async createPaymentIntent({ cart, orderId, amountCents, currency }) {
    const amount = amountCents ?? summarizeCartLines(cart?.lines).subtotalCents;
    const currencyCode = (currency ?? cart?.currency ?? 'USD').toUpperCase();

    const intent = await stripe.paymentIntents.create(
      {
        amount: centsToMinorUnits(amount, currencyCode),
        currency: currencyCode.toLowerCase(),
        automatic_payment_methods: { enabled: true },
        metadata: orderId ? { orderId } : {},
      },
      // A checkout submitted twice asks twice: one order, one intent to pay.
      orderId ? { idempotencyKey: `order-${orderId}-${amount}` } : {}
    );

    log.info({ intentId: intent.id, orderId }, 'Stripe PaymentIntent created');

    return {
      clientSecret: intent.client_secret,
      paymentIntentId: intent.id,
    };
  },
};

/** Stripe Payment Element — embedded checkout (no redirect). */
export const stripeElementProvider = {
  name: 'Card on site',
  requiresRedirect: false,
  supportsPaymentElement: true,
  createCheckoutSession: stripeProvider.createCheckoutSession,
  createPaymentIntent: stripeProvider.createPaymentIntent,
  verifyWebhook: stripeProvider.verifyWebhook,
  handleWebhookEvent: stripeProvider.handleWebhookEvent,
  createRefund: stripeProvider.createRefund,
};
