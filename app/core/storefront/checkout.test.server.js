import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { expectCalledWith, match } from '#/test/helpers/expect.js';
import { clearAllMocks, fn, mockModule } from '#/test/helpers/mock.js';

await mockModule('#/libs/error/index.server.js', {
  handleError: fn(() => ({ error: 'handled' })),
});
await mockModule('#/libs/auth/customer/index.server.js', {
  getCustomerSession: fn().mockResolvedValue(null),
});
await mockModule('#/core/address-validation/index.server.js', {
  normalizeAddressForSession: fn(),
});
await mockModule('#/core/cart/index.server.js', {
  getCart: fn(),
});
await mockModule('#/core/shipping/index.server.js', {
  getAllQuotes: fn(),
});
await mockModule('#/core/checkout/totals.server.js', {
  computeTotals: fn(),
});
await mockModule('#/core/checkout/index.server.js', {
  buildComputeTotalsParams: fn(),
  createCheckoutSession: fn(),
  getCheckoutSession: fn(),
  linkCheckoutCustomer: fn(),
  normaliseCheckoutSessionForDisplay: fn(),
  parseCheckoutSessionFields: fn(),
  updateCheckoutSession: fn(),
});
await mockModule('#/core/checkout/storefront.server.js', {
  buildCheckoutPayload: fn(() => ({ shippingOptionId: 'standard' })),
  buildSessionUpdateData: fn(),
  loadCheckoutDisplayData: fn(),
  persistCheckoutSessionForPlaceOrder: fn(),
  resolveCheckoutPlaceOrderResult: fn(),
});
await mockModule('#/core/orders/index.server.js', {
  getOrderByOrderNumber: fn(),
});
await mockModule('#/core/storefront/page-context.server.js', {
  loadStorefrontPageContext: fn().mockResolvedValue({
    themeId: 'default',
    locale: 'en',
    currency: 'USD',
  }),
});

const { handleError } = await import('#/libs/error/index.server.js');
const { getCart } = await import('#/core/cart/index.server.js');
const { createCheckoutSession, getCheckoutSession } =
  await import('#/core/checkout/index.server.js');
const {
  buildSessionUpdateData,
  persistCheckoutSessionForPlaceOrder,
  resolveCheckoutPlaceOrderResult,
} = await import('#/core/checkout/storefront.server.js');
const { getOrderByOrderNumber } = await import('#/core/orders/index.server.js');
const { appendOrderAccessCookie } =
  await import('#/core/orders/access.server.js');
const { checkoutPageAction, loadCheckoutPage, loadThankYouPage } =
  await import('#/core/storefront/checkout.server.js');

function placeOrderRequest() {
  const form = new FormData();
  form.set('intent', 'place-order');
  return new Request('http://localhost/checkout', {
    method: 'POST',
    headers: { cookie: 'checkout_session=sess_1' },
    body: form,
  });
}

describe('checkoutPageAction', () => {
  beforeEach(() => {
    clearAllMocks();
    getCheckoutSession.mockResolvedValue({ id: 'sess_1', cart: {} });
    buildSessionUpdateData.mockResolvedValue({
      hasAddress: true,
      shippingOptionJson: '{"id":"standard"}',
      shippingAddressJson: '{}',
    });
  });

  it('explains a disabled cart currency instead of a payment failure', async () => {
    resolveCheckoutPlaceOrderResult.mockRejectedValue(
      new Error('CART_CURRENCY_DISABLED')
    );

    const result = await checkoutPageAction({ request: placeOrderRequest() });

    expect(result.error).toMatch(/no longer accepts/);
    expect(handleError).not.toHaveBeenCalled();
  });

  for (const [code, message] of [
    ['CART_EMPTY', /cart is empty/],
    ['CHECKOUT_CHANGED', /cart changed/],
    ['DISCOUNT_MAX_USES_REACHED', /discount/],
    ['GIFT_CARD_INSUFFICIENT_BALANCE', /balance has changed/],
    ['INSUFFICIENT_INVENTORY', /no longer in stock/],
    ['INSUFFICIENT_LOYALTY_POINTS', /balance has changed/],
    ['INSUFFICIENT_STORE_CREDIT', /balance has changed/],
    ['ORDER_CANCELLED', /was cancelled/],
  ]) {
    it(`tells the shopper about ${code}, without an alert`, async () => {
      resolveCheckoutPlaceOrderResult.mockRejectedValue(new Error(code));

      const result = await checkoutPageAction({ request: placeOrderRequest() });

      expect(result.error).toMatch(message);
      expect(handleError).not.toHaveBeenCalled();
    });
  }

  it('goes on with the placed order when the form is submitted again', async () => {
    getCheckoutSession.mockResolvedValue({
      id: 'sess_1',
      step: 'completed',
      cart: {},
    });
    resolveCheckoutPlaceOrderResult.mockResolvedValue({
      type: 'redirect',
      order: { id: 'ord_1', orderNumber: 'ORD-1' },
      url: 'http://localhost/thank-you/ORD-1',
    });

    const headers = new Headers();
    const response = await checkoutPageAction({
      request: placeOrderRequest(),
      headers,
    });

    expect(persistCheckoutSessionForPlaceOrder).not.toHaveBeenCalled();
    expect(response.headers.get('Location')).toBe(
      'http://localhost/thank-you/ORD-1'
    );
    // This browser may open the confirmation page, as after the first submit.
    expect(headers.get('Set-Cookie')).toContain('Path=/thank-you/ORD-1');
  });

  it('goes on with the order when another submit placed it meanwhile', async () => {
    persistCheckoutSessionForPlaceOrder.mockRejectedValueOnce(
      Object.assign(new Error('done'), { code: 'CHECKOUT_SESSION_COMPLETED' })
    );
    resolveCheckoutPlaceOrderResult.mockResolvedValue({
      type: 'redirect',
      order: { id: 'ord_1', orderNumber: 'ORD-1' },
      url: 'http://localhost/thank-you/ORD-1',
    });

    const headers = new Headers();
    const response = await checkoutPageAction({
      request: placeOrderRequest(),
      headers,
    });

    expect(response.status).toBe(302);
    expect(headers.get('Set-Cookie')).toContain('Path=/thank-you/ORD-1');
  });

  it('reports other place-order failures through handleError', async () => {
    resolveCheckoutPlaceOrderResult.mockRejectedValue(new Error('boom'));

    const result = await checkoutPageAction({ request: placeOrderRequest() });

    expectCalledWith(
      handleError,
      match.any(Error),
      match.objectContaining({ source: 'storefront.checkout.placeOrder' })
    );
    expect(result).toEqual({ error: 'handled' });
  });
});

describe('loadCheckoutPage', () => {
  beforeEach(() => {
    clearAllMocks();
    getCart.mockResolvedValue({ id: 'cart_1', lines: [{ id: 'line_1' }] });
    createCheckoutSession.mockResolvedValue({ id: 'sess_2' });
  });

  /** @param {string} step */
  async function sessionCookieAfter(step) {
    getCheckoutSession.mockResolvedValue({ id: 'sess_1', step });
    const headers = new Headers();
    await loadCheckoutPage({
      request: new Request('http://localhost/checkout', {
        headers: { cookie: 'cart_token=cart; checkout_session=sess_1' },
      }),
      headers,
    });
    return headers.get('Set-Cookie');
  }

  it('resumes an open checkout', async () => {
    expect(await sessionCookieAfter('checkout')).toContain('sess_1');
    expect(createCheckoutSession).not.toHaveBeenCalled();
  });

  it('starts a new checkout when the last one placed its order', async () => {
    expect(await sessionCookieAfter('completed')).toContain('sess_2');
  });
});

describe('loadThankYouPage', () => {
  beforeEach(() => {
    clearAllMocks();
  });

  it('returns order and clears checkout session cookie', async () => {
    const order = { id: 'ord_1', orderNumber: 'ORD-100', lines: [] };
    getOrderByOrderNumber.mockResolvedValue(order);
    const placed = new Headers();
    appendOrderAccessCookie(placed, order);

    const headers = new Headers();
    const data = await loadThankYouPage({
      request: new Request('http://localhost/thank-you/ORD-100', {
        headers: { cookie: placed.get('Set-Cookie').split(';')[0] },
      }),
      params: { orderNumber: 'ORD-100' },
      headers,
    });

    expect(getOrderByOrderNumber).toHaveBeenCalledWith('ORD-100');
    expect(headers.get('Set-Cookie')).toContain('checkout_session=');
    expect(headers.get('Set-Cookie')).toContain('Max-Age=0');
    expect(data.order.orderNumber).toBe('ORD-100');
    expect(data.themeId).toBe('default');
  });

  it('answers a visitor who may not see the order as if it did not exist', async () => {
    getOrderByOrderNumber.mockResolvedValue({
      id: 'ord_1',
      orderNumber: 'ORD-100',
      customerId: 'cus_1',
      lines: [],
    });

    const headers = new Headers();
    const result = await loadThankYouPage({
      request: new Request('http://localhost/thank-you/ORD-100'),
      params: { orderNumber: 'ORD-100' },
      headers,
    });

    expect(result.status).toBe(404);
    expect(headers.get('Set-Cookie')).toBeNull();
  });

  it('returns a 404 Response when order is missing', async () => {
    getOrderByOrderNumber.mockResolvedValue(null);

    const headers = new Headers();
    const result = await loadThankYouPage({
      request: new Request('http://localhost/thank-you/MISSING'),
      params: { orderNumber: 'MISSING' },
      headers,
    });

    expect(result).toBeInstanceOf(Response);
    expect(result.status).toBe(404);
    expect(headers.get('Set-Cookie')).toBeNull();
  });
});
