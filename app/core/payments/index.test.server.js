// app/core/payments/index.test.server.js

import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import {
  clearAllMocks,
  fn,
  importFresh,
  mockModule,
  stubEnv,
  unstubAllEnvs,
} from '#/test/helpers/mock.js';

// ---------------------------------------------------------------------------
// Mocks — defined before the module mocks that use them.
// ---------------------------------------------------------------------------

const mockSessionCreate = fn();
const mockRefundsCreate = fn();
const mockConstructEvent = fn();

await mockModule('#/utils/logger.server.js', {
  default: {
    child: fn(() => ({
      info: fn(),
      error: fn(),
      debug: fn(),
      warn: fn(),
    })),
    info: fn(),
    error: fn(),
  },
});

await mockModule(
  'stripe',
  (() => {
    const MockStripe = fn().mockImplementation(function () {
      return {
        checkout: {
          sessions: {
            create: mockSessionCreate,
          },
        },
        refunds: {
          create: mockRefundsCreate,
        },
        webhooks: {
          constructEvent: mockConstructEvent,
        },
      };
    });
    return { default: MockStripe };
  })()
);

stubEnv('STRIPE_WEBHOOK_SECRET', 'whsec_test');

const { _registry, createPaymentSession, getProvider, registerProvider } =
  await import('#/core/payments/index.server.js');
const { stripeProvider } = await import('#/core/payments/stripe.server.js');
unstubAllEnvs();

// ---------------------------------------------------------------------------
// Import modules AFTER mocks are registered.
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeCart({
  currency = 'USD',
  lines = [{ priceCentsSnapshot: 1999, titleSnapshot: 'Widget', quantity: 2 }],
} = {}) {
  return { currency, lines };
}

function makeRequest({ signature = 'sig_test', body = '{"id":"evt_1"}' } = {}) {
  return {
    headers: {
      get: fn((name) => {
        if (name === 'stripe-signature') return signature;
        return null;
      }),
    },
    text: fn().mockResolvedValue(body),
  };
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('payment registry', () => {
  beforeEach(() => {
    // Clear registry between tests to avoid state leakage.
    _registry.clear();
    clearAllMocks();
  });

  it('registerProvider + getProvider returns the same provider object', () => {
    const provider = { createCheckoutSession: fn() };
    registerProvider('test', provider);
    expect(getProvider('test')).toBe(provider);
  });

  it('getProvider throws for an unknown provider id', () => {
    expect(() => getProvider('nonexistent')).toThrow(
      'Payment provider "nonexistent" is not registered'
    );
  });

  it('createPaymentSession delegates to the registered provider', async () => {
    const fakeSession = { id: 'cs_fake', url: 'https://pay.example/cs_fake' };
    const provider = {
      createCheckoutSession: fn().mockResolvedValue(fakeSession),
    };
    registerProvider('fake', provider);

    const params = { cart: makeCart(), successUrl: '/ok', cancelUrl: '/no' };
    const result = await createPaymentSession('fake', params);

    expect(provider.createCheckoutSession).toHaveBeenCalledTimes(1);
    expect(provider.createCheckoutSession).toHaveBeenCalledWith(params);
    expect(result).toBe(fakeSession);
  });
});

describe('stripeProvider.createCheckoutSession', () => {
  beforeEach(() => {
    clearAllMocks();
    mockSessionCreate.mockResolvedValue({
      id: 'cs_stripe_123',
      url: 'https://checkout.stripe.com/cs_stripe_123',
    });
  });

  it('builds line_items with lowercase currency and unit_amount from priceCentsSnapshot', async () => {
    const cart = makeCart({
      currency: 'EUR',
      lines: [
        { priceCentsSnapshot: 4999, titleSnapshot: 'T-Shirt', quantity: 1 },
        { priceCentsSnapshot: 999, titleSnapshot: 'Sticker', quantity: 3 },
      ],
    });

    const result = await stripeProvider.createCheckoutSession({
      cart,
      successUrl: 'https://example.com/success',
      cancelUrl: 'https://example.com/cancel',
    });

    expect(mockSessionCreate).toHaveBeenCalledTimes(1);
    const args = mockSessionCreate.mock.calls[0].arguments;
    expect(args[0].mode).toBe('payment');
    expect(args[0].success_url).toBe('https://example.com/success');
    expect(args[0].cancel_url).toBe('https://example.com/cancel');
    expect(args[0].line_items).toEqual([
      {
        price_data: {
          currency: 'eur',
          unit_amount: 4999,
          product_data: { name: 'T-Shirt' },
        },
        quantity: 1,
      },
      {
        price_data: {
          currency: 'eur',
          unit_amount: 999,
          product_data: { name: 'Sticker' },
        },
        quantity: 3,
      },
    ]);
    expect(result).toEqual({
      id: 'cs_stripe_123',
      url: 'https://checkout.stripe.com/cs_stripe_123',
    });
  });

  it('uses a single order-total line item when amountCents differs from cart subtotal', async () => {
    const cart = makeCart({
      currency: 'USD',
      lines: [
        { priceCentsSnapshot: 2000, titleSnapshot: 'Widget', quantity: 1 },
      ],
    });

    await stripeProvider.createCheckoutSession({
      cart,
      amountCents: 2700,
      currency: 'USD',
      successUrl: '/ok',
      cancelUrl: '/no',
    });

    const args = mockSessionCreate.mock.calls[0].arguments;
    expect(args[0].line_items).toEqual([
      {
        price_data: {
          currency: 'usd',
          unit_amount: 2700,
          product_data: { name: 'Order total' },
        },
        quantity: 1,
      },
    ]);
  });

  it('lowercases the currency from the cart', async () => {
    const cart = makeCart({ currency: 'GBP' });
    await stripeProvider.createCheckoutSession({
      cart,
      successUrl: '/ok',
      cancelUrl: '/no',
    });

    const args = mockSessionCreate.mock.calls[0].arguments;
    expect(args[0].line_items[0].price_data.currency).toBe('gbp');
  });

  it('charges zero-decimal currencies in whole units as a single total line', async () => {
    // ¥1,000.00 × 2 stored as cents → Stripe expects 2000 (yen)
    const cart = makeCart({
      currency: 'JPY',
      lines: [
        { priceCentsSnapshot: 100000, titleSnapshot: 'Tea', quantity: 2 },
      ],
    });

    await stripeProvider.createCheckoutSession({
      cart,
      successUrl: '/ok',
      cancelUrl: '/no',
    });

    const args = mockSessionCreate.mock.calls[0].arguments;
    expect(args[0].line_items).toEqual([
      {
        price_data: {
          currency: 'jpy',
          unit_amount: 2000,
          product_data: { name: 'Order total' },
        },
        quantity: 1,
      },
    ]);
  });
});

describe('stripeProvider.verifyWebhook', () => {
  beforeEach(() => {
    clearAllMocks();
  });

  it('rejects webhooks when the signing secret is not set', async () => {
    stubEnv('STRIPE_WEBHOOK_SECRET', '');
    const { stripeProvider: unconfigured } = await importFresh(
      '#/core/payments/stripe.server.js'
    );
    unstubAllEnvs();

    await expect(unconfigured.verifyWebhook(makeRequest())).rejects.toThrow(
      'STRIPE_WEBHOOK_SECRET is not set'
    );
    expect(mockConstructEvent).not.toHaveBeenCalled();
  });

  it('calls constructEvent with raw body and returns { event, rawBody }', async () => {
    const fakeEvent = { id: 'evt_abc', type: 'checkout.session.completed' };
    mockConstructEvent.mockReturnValue(fakeEvent);

    const rawBody = '{"id":"evt_abc"}';
    const req = makeRequest({ signature: 'sig_real', body: rawBody });

    const result = await stripeProvider.verifyWebhook(req);

    expect(mockConstructEvent).toHaveBeenCalledTimes(1);
    const [calledBody, calledSig] = mockConstructEvent.mock.calls[0].arguments;
    expect(calledBody).toBe(rawBody);
    expect(calledSig).toBe('sig_real');
    expect(result.event).toBe(fakeEvent);
    expect(result.rawBody).toBe(rawBody);
  });

  it('throws when stripe-signature header is missing', async () => {
    const req = makeRequest({ signature: null });

    await expect(stripeProvider.verifyWebhook(req)).rejects.toThrow(
      'Missing stripe-signature header'
    );
    expect(mockConstructEvent).not.toHaveBeenCalled();
  });
});

describe('stripeProvider.createRefund', () => {
  beforeEach(() => {
    clearAllMocks();
  });

  it('calls stripe.refunds.create and returns { refundId, status }', async () => {
    mockRefundsCreate.mockResolvedValue({ id: 're_123', status: 'succeeded' });

    const result = await stripeProvider.createRefund({
      paymentIntentId: 'pi_abc',
      amountCents: 500,
      reason: 'requested_by_customer',
    });

    expect(mockRefundsCreate).toHaveBeenCalledTimes(1);
    expect(mockRefundsCreate).toHaveBeenCalledWith({
      payment_intent: 'pi_abc',
      amount: 500,
      reason: 'requested_by_customer',
    });
    expect(result).toEqual({ refundId: 're_123', status: 'succeeded' });
  });

  it('sends a reason Stripe does not know as metadata, and the idempotency key', async () => {
    mockRefundsCreate.mockResolvedValue({ id: 're_2', status: 'succeeded' });

    await stripeProvider.createRefund({
      paymentIntentId: 'pi_abc',
      amountCents: 500,
      reason: 'Return ret_1',
      idempotencyKey: 'refund-1',
    });

    expect(mockRefundsCreate).toHaveBeenCalledWith(
      {
        payment_intent: 'pi_abc',
        amount: 500,
        reason: 'requested_by_customer',
        metadata: { reason: 'Return ret_1' },
      },
      { idempotencyKey: 'refund-1' }
    );
  });

  it('converts zero-decimal refund amounts to whole units', async () => {
    mockRefundsCreate.mockResolvedValue({ id: 're_jpy', status: 'succeeded' });

    await stripeProvider.createRefund({
      paymentIntentId: 'pi_jpy',
      amountCents: 50000,
      currency: 'JPY',
    });

    expect(mockRefundsCreate).toHaveBeenCalledWith({
      payment_intent: 'pi_jpy',
      amount: 500,
      reason: 'requested_by_customer',
    });
  });
});

describe('stripeProvider.handleWebhookEvent', () => {
  it('returns type payment.succeeded for payment_intent.succeeded', async () => {
    const event = {
      type: 'payment_intent.succeeded',
      data: {
        object: {
          id: 'pi_xyz',
          amount: 2000,
          currency: 'usd',
          metadata: { orderId: 'ord_1' },
        },
      },
    };

    const result = await stripeProvider.handleWebhookEvent(event);

    expect(result.type).toBe('payment.succeeded');
    expect(result.orderId).toBe('ord_1');
    expect(result.amount).toBe(2000);
    expect(result.currency).toBe('USD');
    expect(result.paymentIntentId).toBe('pi_xyz');
  });

  /** @param {string} type @param {object} session */
  function sessionEvent(type, session) {
    return {
      type,
      data: {
        object: {
          id: 'cs_1',
          amount_total: 2000,
          currency: 'usd',
          payment_status: 'paid',
          payment_intent: 'pi_hosted',
          metadata: { orderId: 'ord_1' },
          ...session,
        },
      },
    };
  }

  it('returns the payment intent of a paid checkout session', async () => {
    const result = await stripeProvider.handleWebhookEvent(
      sessionEvent('checkout.session.completed', {})
    );

    expect(result).toEqual({
      type: 'payment.succeeded',
      orderId: 'ord_1',
      amount: 2000,
      currency: 'USD',
      paymentIntentId: 'pi_hosted',
    });
  });

  it('returns stored cents for zero-decimal currencies', async () => {
    const result = await stripeProvider.handleWebhookEvent(
      sessionEvent('checkout.session.completed', { currency: 'jpy' })
    );

    expect(result.amount).toBe(200000);
  });

  it('uses the shop currency of an adaptive-pricing session', async () => {
    const result = await stripeProvider.handleWebhookEvent(
      sessionEvent('checkout.session.completed', {
        amount_total: 1850,
        currency: 'eur',
        currency_conversion: { amount_total: 2000, source_currency: 'usd' },
      })
    );

    expect(result.amount).toBe(2000);
    expect(result.currency).toBe('USD');
  });

  it('waits for the money of delayed payment methods', async () => {
    const completed = await stripeProvider.handleWebhookEvent(
      sessionEvent('checkout.session.completed', { payment_status: 'unpaid' })
    );
    const succeeded = await stripeProvider.handleWebhookEvent(
      sessionEvent('checkout.session.async_payment_succeeded', {})
    );
    const failed = await stripeProvider.handleWebhookEvent(
      sessionEvent('checkout.session.async_payment_failed', {})
    );

    expect(completed).toEqual({ type: 'payment.other' });
    expect(succeeded.type).toBe('payment.succeeded');
    expect(failed).toEqual({ type: 'payment.failed', orderId: 'ord_1' });
  });

  it('returns type payment.other for unhandled event types', async () => {
    const event = { type: 'customer.created', data: { object: {} } };
    const result = await stripeProvider.handleWebhookEvent(event);
    expect(result).toEqual({ type: 'payment.other' });
  });
});
