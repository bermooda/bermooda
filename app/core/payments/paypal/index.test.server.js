// app/core/payments/paypal.test.server.js

import { afterEach, beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { resetDatabase } from '#/test/helpers/db.js';
import {
  clearAllMocks,
  fn,
  importFresh,
  mockModule,
  stubEnv,
  stubGlobal,
  unstubAllEnvs,
  unstubAllGlobals,
} from '#/test/helpers/mock.js';
import { insertOrder } from '#/test/helpers/rows.js';

await mockModule('#/utils/logger.server.js', {
  default: {
    child: fn(() => ({
      info: fn(),
      error: fn(),
      warn: fn(),
    })),
  },
});

const { paypalProvider } =
  await import('#/core/payments/paypal/index.server.js');

describe('paypalProvider', () => {
  beforeEach(() => {
    clearAllMocks();
    delete process.env.PAYPAL_CLIENT_ID;
    delete process.env.PAYPAL_CLIENT_SECRET;
  });

  it('returns dev fallback session when credentials are missing', async () => {
    const result = await paypalProvider.createCheckoutSession({
      cart: {
        currency: 'USD',
        lines: [{ priceCentsSnapshot: 1999, quantity: 1 }],
      },
      orderId: 'ord_1',
      successUrl: 'https://example.com/success',
      cancelUrl: 'https://example.com/cancel',
    });

    expect(result.id).toContain('paypal_dev');
    expect(result.url).toBe('https://example.com/success');
  });

  it('refuses to simulate a checkout in production', async () => {
    stubEnv('NODE_ENV', 'production');
    try {
      await expect(
        paypalProvider.createCheckoutSession({
          amountCents: 1999,
          successUrl: 'https://example.com/success',
          cancelUrl: 'https://example.com/cancel',
        })
      ).rejects.toThrow('PAYPAL_NOT_CONFIGURED');
    } finally {
      unstubAllEnvs();
    }
  });
});

describe('paypalProvider webhooks', () => {
  const RAW_EVENT =
    '{ "id": "WH-1",  "event_type": "PAYMENT.CAPTURE.COMPLETED" }';
  const CAPTURE = {
    id: 'cap_1',
    status: 'COMPLETED',
    amount: { value: '25.00', currency_code: 'USD' },
  };

  beforeEach(async () => {
    await resetDatabase();
    stubEnv('PAYPAL_CLIENT_ID', 'client');
    stubEnv('PAYPAL_CLIENT_SECRET', 'secret');
    stubEnv('PAYPAL_WEBHOOK_ID', 'WH-CONFIGURED');
  });

  afterEach(() => {
    unstubAllEnvs();
    unstubAllGlobals();
  });

  /**
   * Stubs `fetch`: the token endpoint, then `answer(url, init)` as
   * `[status, body]`.
   */
  async function connect(answer) {
    const calls = [];
    stubGlobal(
      'fetch',
      fn(async (url, init) => {
        if (String(url).endsWith('/v1/oauth2/token')) {
          return Response.json({ access_token: 'tok', expires_in: 3600 });
        }
        calls.push({ path: new URL(url).pathname, init });
        const [status, body] = answer(new URL(url).pathname, init);
        return Response.json(body, { status });
      })
    );
    const { paypalProvider: provider } = await importFresh(
      '#/core/payments/paypal/index.server.js'
    );
    return { provider, calls };
  }

  function webhook(headers = {}) {
    return new Request('https://shop.test/webhooks/paypal', {
      method: 'POST',
      headers: {
        'PAYPAL-AUTH-ALGO': 'SHA256withRSA',
        'PAYPAL-CERT-URL': 'https://api.paypal.com/cert',
        'PAYPAL-TRANSMISSION-ID': 'tx_1',
        'PAYPAL-TRANSMISSION-SIG': 'sig',
        'PAYPAL-TRANSMISSION-TIME': '2026-01-01T00:00:00Z',
        ...headers,
      },
      body: RAW_EVENT,
    });
  }

  function approved(orderId) {
    return {
      event_type: 'CHECKOUT.ORDER.APPROVED',
      resource: { id: 'PP-1', purchase_units: [{ custom_id: orderId }] },
    };
  }

  function captured(capture) {
    return { purchase_units: [{ payments: { captures: [capture] } }] };
  }

  it('accepts an event PayPal verifies, sending its exact bytes', async () => {
    const { provider, calls } = await connect(() => [
      200,
      { verification_status: 'SUCCESS' },
    ]);

    const { event } = await provider.verifyWebhook(webhook());

    expect(event.id).toBe('WH-1');
    expect(calls[0].path).toBe('/v1/notifications/verify-webhook-signature');
    expect(calls[0].init.body).toContain(`"webhook_event":${RAW_EVENT}`);
    expect(JSON.parse(calls[0].init.body)).toMatchObject({
      webhook_id: 'WH-CONFIGURED',
      transmission_id: 'tx_1',
      transmission_sig: 'sig',
      transmission_time: '2026-01-01T00:00:00Z',
      auth_algo: 'SHA256withRSA',
      cert_url: 'https://api.paypal.com/cert',
    });
  });

  it('rejects an event PayPal does not verify', async () => {
    const failed = await connect(() => [
      200,
      { verification_status: 'FAILURE' },
    ]);
    await expect(failed.provider.verifyWebhook(webhook())).rejects.toThrow(
      'PAYPAL_SIGNATURE_INVALID'
    );

    const broken = await connect(() => [500, {}]);
    await expect(broken.provider.verifyWebhook(webhook())).rejects.toThrow(
      'PAYPAL_SIGNATURE_INVALID'
    );
  });

  it('rejects events without a signature or a configured webhook', async () => {
    const { provider, calls } = await connect(() => [200, {}]);
    await expect(
      provider.verifyWebhook(webhook({ 'PAYPAL-TRANSMISSION-SIG': '' }))
    ).rejects.toThrow('Missing PayPal signature headers');

    stubEnv('PAYPAL_WEBHOOK_ID', '');
    const unconfigured = await connect(() => [200, {}]);
    await expect(
      unconfigured.provider.verifyWebhook(webhook())
    ).rejects.toThrow('PAYPAL_NOT_CONFIGURED');
    expect(calls).toHaveLength(0);
  });

  it('captures an approved order and returns the capture id', async () => {
    const order = await insertOrder({ status: 'pending' });
    const { provider, calls } = await connect(() => [201, captured(CAPTURE)]);

    const result = await provider.handleWebhookEvent(approved(order.id));

    expect(calls).toHaveLength(1);
    expect(calls[0].path).toBe('/v2/checkout/orders/PP-1/capture');
    expect(calls[0].init.headers['PayPal-Request-Id']).toBe('capture-PP-1');
    expect(result).toEqual({
      type: 'payment.succeeded',
      orderId: order.id,
      amount: 2500,
      currency: 'USD',
      paymentIntentId: 'cap_1',
    });
  });

  it('reads the capture of an order that was already captured', async () => {
    const order = await insertOrder({ status: 'pending' });
    const { provider } = await connect((path) =>
      path.endsWith('/capture')
        ? [422, { details: [{ issue: 'ORDER_ALREADY_CAPTURED' }] }]
        : [200, captured(CAPTURE)]
    );

    const result = await provider.handleWebhookEvent(approved(order.id));

    expect(result).toMatchObject({
      type: 'payment.succeeded',
      paymentIntentId: 'cap_1',
    });
  });

  it('does not report a payment before the capture completes', async () => {
    const order = await insertOrder({ status: 'pending' });
    const pending = await connect(() => [
      201,
      captured({ ...CAPTURE, status: 'PENDING' }),
    ]);
    expect(
      await pending.provider.handleWebhookEvent(approved(order.id))
    ).toEqual({ type: 'payment.other' });

    const declined = await connect(() => [
      422,
      { details: [{ issue: 'INSTRUMENT_DECLINED' }] },
    ]);
    expect(
      await declined.provider.handleWebhookEvent(approved(order.id))
    ).toEqual({ type: 'payment.failed', orderId: order.id });

    const broken = await connect(() => [503, {}]);
    await expect(
      broken.provider.handleWebhookEvent(approved(order.id))
    ).rejects.toThrow('PAYPAL_CAPTURE_FAILED');
  });

  it('does not capture an order that does not await payment', async () => {
    const order = await insertOrder({ status: 'cancelled' });
    const { provider, calls } = await connect(() => [201, captured(CAPTURE)]);

    const results = [
      await provider.handleWebhookEvent(approved(order.id)),
      await provider.handleWebhookEvent(approved('unknown')),
      await provider.handleWebhookEvent(approved(undefined)),
    ];

    expect(results.every(({ type }) => type === 'payment.other')).toBe(true);
    expect(calls).toHaveLength(0);
  });

  it('reports a completed capture', async () => {
    const { provider } = await connect(() => [200, {}]);

    const result = await provider.handleWebhookEvent({
      event_type: 'PAYMENT.CAPTURE.COMPLETED',
      resource: { ...CAPTURE, custom_id: 'ord_abc' },
    });

    expect(result).toEqual({
      type: 'payment.succeeded',
      orderId: 'ord_abc',
      amount: 2500,
      currency: 'USD',
      paymentIntentId: 'cap_1',
    });
  });
});

describe('paypalProvider amounts', () => {
  beforeEach(() => {
    stubEnv('PAYPAL_CLIENT_ID', 'client');
    stubEnv('PAYPAL_CLIENT_SECRET', 'secret');
  });

  afterEach(() => {
    unstubAllEnvs();
    unstubAllGlobals();
  });

  function stubPayPalFetch(body) {
    const fetchMock = fn(async (url) => ({
      ok: true,
      json: async () =>
        String(url).endsWith('/v1/oauth2/token')
          ? { access_token: 'tok', expires_in: 3600 }
          : body,
    }));
    stubGlobal('fetch', fetchMock);
    return fetchMock;
  }

  function sentAmount(fetchMock) {
    const [, init] = fetchMock.mock.calls.at(-1).arguments;
    return JSON.parse(init.body);
  }

  it('sends zero-decimal order amounts without decimals', async () => {
    const fetchMock = stubPayPalFetch({
      id: 'pp_1',
      links: [{ rel: 'approve', href: 'https://paypal.test/approve' }],
    });
    const { paypalProvider: provider } = await importFresh(
      '#/core/payments/paypal/index.server.js'
    );

    await provider.createCheckoutSession({
      amountCents: 100000,
      currency: 'JPY',
      orderId: 'ord_1',
      successUrl: '/ok',
      cancelUrl: '/no',
    });

    expect(sentAmount(fetchMock).purchase_units[0].amount).toEqual({
      currency_code: 'JPY',
      value: '1000',
    });
  });

  it('sends refund amounts at the currency precision', async () => {
    const fetchMock = stubPayPalFetch({ id: 'rf_1', status: 'COMPLETED' });
    const { paypalProvider: provider } = await importFresh(
      '#/core/payments/paypal/index.server.js'
    );

    await provider.createRefund({
      paymentIntentId: 'cap_1',
      amountCents: 1999,
      currency: 'USD',
    });

    expect(sentAmount(fetchMock).amount).toEqual({
      value: '19.99',
      currency_code: 'USD',
    });
  });

  it('makes a repeated refund request safe and reports refusals', async () => {
    const fetchMock = stubPayPalFetch({ id: 'rf_1', status: 'COMPLETED' });
    const { paypalProvider: provider } = await importFresh(
      '#/core/payments/paypal/index.server.js'
    );
    const refund = { paymentIntentId: 'cap_1', amountCents: 100 };

    await provider.createRefund({ ...refund, idempotencyKey: 'refund-1' });
    const [, init] = fetchMock.mock.calls.at(-1).arguments;
    expect(init.headers['PayPal-Request-Id']).toBe('refund-1');

    fetchMock.mockImplementation(async () => ({
      ok: false,
      status: 422,
      text: async () => 'CAPTURE_FULLY_REFUNDED',
    }));
    await expect(provider.createRefund(refund)).rejects.toMatchObject({
      message: 'PAYPAL_REFUND_FAILED',
      status: 422,
    });
  });

  it('refuses a refund when PayPal is not configured', async () => {
    stubEnv('PAYPAL_CLIENT_ID', '');
    const { paypalProvider: provider } = await importFresh(
      '#/core/payments/paypal/index.server.js'
    );
    await expect(
      provider.createRefund({ paymentIntentId: 'cap_1', amountCents: 100 })
    ).rejects.toMatchObject({ message: 'PAYPAL_NOT_CONFIGURED', status: 401 });
  });
});
