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

const { loadCheckoutDisplayData } =
  await import('#/core/checkout/storefront.server.js');
const { getRequestCurrency } = await import('#/core/currency/index.server.js');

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
