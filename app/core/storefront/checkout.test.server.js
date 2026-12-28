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
const { getCheckoutSession } = await import('#/core/checkout/index.server.js');
const { buildSessionUpdateData, resolveCheckoutPlaceOrderResult } =
  await import('#/core/checkout/storefront.server.js');
const { getOrderByOrderNumber } = await import('#/core/orders/index.server.js');
const { appendOrderAccessCookie } =
  await import('#/core/orders/access.server.js');
const { checkoutPageAction, loadThankYouPage } =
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
