import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { clearAllMocks, fn, mockModule } from '#/test/helpers/mock.js';

await mockModule('#/core/address-validation/index.server.js', {
  normalizeAddressForSession: fn(),
  parseAddressInput: fn(),
});
await mockModule('#/core/currency/index.server.js', {
  getRequestCurrency: fn().mockResolvedValue('USD'),
});
await mockModule('#/core/loyalty/index.server.js', {
  getCustomerLoyaltySummary: fn(),
});
await mockModule('#/core/payments/index.server.js', {
  createPaymentIntent: fn(),
  createPaymentSession: fn(),
  getProvider: fn(),
  listProvidersWithDetails: fn(() => []),
});
await mockModule('#/core/shipping/index.server.js', {
  getAllQuotes: fn(),
  resolveShippingOption: fn(),
});
await mockModule('#/core/store-credit/index.server.js', {
  getCustomerStoreCreditSummary: fn(),
});
await mockModule('#/core/checkout/totals.server.js', {
  computeTotals: fn().mockResolvedValue({ totalCents: 0 }),
});
await mockModule('#/core/orders/place.server.js', {
  attachPaymentIntent: fn(),
  placeOrder: fn(),
});
await mockModule('#/core/themes/index.server.js', {
  getSlotBlocksMap: fn().mockResolvedValue({}),
});
await mockModule('#/core/i18n/index.server.js', {
  getRequestLocale: fn().mockResolvedValue('en'),
});
await mockModule('#/core/checkout/index.server.js', {
  buildComputeTotalsParams: fn(() => ({})),
  getCheckoutSession: fn(),
  parseCheckoutSessionFields: fn(() => ({ shippingAddress: null })),
  normaliseCheckoutSessionForDisplay: fn((session) => session),
  updateCheckoutSession: fn(),
});

const { loadCheckoutDisplayData, resolveCheckoutPlaceOrderResult } =
  await import('#/core/checkout/storefront.server.js');
const { getRequestCurrency } = await import('#/core/currency/index.server.js');
const { placeOrder } = await import('#/core/orders/place.server.js');
const { createPaymentIntent } = await import('#/core/payments/index.server.js');

describe('loadCheckoutDisplayData', () => {
  beforeEach(() => {
    clearAllMocks();
  });

  const request = new Request('http://localhost/checkout');

  it("displays totals in the cart's currency, not the request currency", async () => {
    const cart = { id: 'cart_1', currency: 'EUR', lines: [] };

    const data = await loadCheckoutDisplayData(request, { cart }, cart);

    expect(data.currency).toBe('EUR');
    expect(getRequestCurrency).not.toHaveBeenCalled();
  });

  it('falls back to the request currency without a cart', async () => {
    const data = await loadCheckoutDisplayData(request, null, null);

    expect(data.currency).toBe('USD');
  });
});

describe('resolveCheckoutPlaceOrderResult', () => {
  /** @param {string} status status of the order the checkout placed */
  function submitAgain(status) {
    placeOrder.mockResolvedValue({
      id: 'order_1',
      orderNumber: 'ORD-1',
      paymentProvider: 'stripe_element',
      totalCents: 1000,
      status,
    });
    return resolveCheckoutPlaceOrderResult({
      sessionId: 'sess_1',
      session: { cart: { lines: [] } },
      payload: {},
      request: new Request('http://localhost/checkout'),
    });
  }

  it('does not ask to pay again for a paid order', async () => {
    expect(await submitAgain('confirmed')).toEqual({
      type: 'redirect',
      order: {
        id: 'order_1',
        orderNumber: 'ORD-1',
        paymentProvider: 'stripe_element',
        totalCents: 1000,
        status: 'confirmed',
      },
      url: 'http://localhost/thank-you/ORD-1',
    });
    expect(createPaymentIntent).not.toHaveBeenCalled();
  });

  it('does not take a payment for a cancelled order', async () => {
    await expect(submitAgain('cancelled')).rejects.toThrow('ORDER_CANCELLED');
    expect(createPaymentIntent).not.toHaveBeenCalled();
  });
});
