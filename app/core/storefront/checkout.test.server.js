import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('#/libs/auth/customer/index.server.js', () => ({
  getCustomerSession: vi.fn().mockResolvedValue(null),
}));
vi.mock('#/libs/error/index.server.js', () => ({
  handleError: vi.fn(() => ({ error: 'handled' })),
}));
vi.mock('#/core/address-validation/index.server.js', () => ({
  normalizeAddressForSession: vi.fn(),
}));
vi.mock('#/core/cart/index.server.js', () => ({
  getCart: vi.fn(),
}));
vi.mock('#/core/checkout/index.server.js', () => ({
  buildComputeTotalsParams: vi.fn(),
  createCheckoutSession: vi.fn(),
  getCheckoutSession: vi.fn(),
  linkCheckoutCustomer: vi.fn(),
  normaliseCheckoutSessionForDisplay: vi.fn(),
  parseCheckoutSessionFields: vi.fn(),
  updateCheckoutSession: vi.fn(),
}));
vi.mock('#/core/checkout/storefront.server.js', () => ({
  buildCheckoutPayload: vi.fn(() => ({ shippingOptionId: 'standard' })),
  buildSessionUpdateData: vi.fn(),
  loadCheckoutDisplayData: vi.fn(),
  persistCheckoutSessionForPlaceOrder: vi.fn(),
  resolveCheckoutPlaceOrderResult: vi.fn(),
}));
vi.mock('#/core/checkout/totals.server.js', () => ({
  computeTotals: vi.fn(),
}));
vi.mock('#/core/orders/index.server.js', () => ({
  getOrderByOrderNumber: vi.fn(),
}));
vi.mock('#/core/shipping/index.server.js', () => ({
  getAllQuotes: vi.fn(),
}));
vi.mock('#/core/storefront/page-context.server.js', () => ({
  loadStorefrontPageContext: vi.fn().mockResolvedValue({
    themeId: 'default',
    locale: 'en',
    currency: 'USD',
  }),
}));

import { handleError } from '#/libs/error/index.server.js';
import { getCheckoutSession } from '#/core/checkout/index.server.js';
import {
  buildSessionUpdateData,
  resolveCheckoutPlaceOrderResult,
} from '#/core/checkout/storefront.server.js';
import { getOrderByOrderNumber } from '#/core/orders/index.server.js';
import {
  checkoutPageAction,
  loadThankYouPage,
} from '#/core/storefront/checkout.server.js';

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
    vi.clearAllMocks();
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

    expect(handleError).toHaveBeenCalledWith(
      expect.any(Error),
      expect.objectContaining({ source: 'storefront.checkout.placeOrder' })
    );
    expect(result).toEqual({ error: 'handled' });
  });
});

describe('loadThankYouPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns order and clears checkout session cookie', async () => {
    getOrderByOrderNumber.mockResolvedValue({
      id: 'ord_1',
      orderNumber: 'ORD-100',
      lines: [],
    });

    const headers = new Headers();
    const data = await loadThankYouPage({
      request: new Request('http://localhost/thank-you/ORD-100'),
      params: { orderNumber: 'ORD-100' },
      headers,
    });

    expect(getOrderByOrderNumber).toHaveBeenCalledWith('ORD-100');
    expect(headers.get('Set-Cookie')).toContain('checkout_session=');
    expect(headers.get('Set-Cookie')).toContain('Max-Age=0');
    expect(data.order.orderNumber).toBe('ORD-100');
    expect(data.themeId).toBe('default');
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
