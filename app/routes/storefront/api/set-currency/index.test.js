import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { clearAllMocks, fn, mockModule } from '#/test/helpers/mock.js';

await mockModule('#/libs/error/index.server.js', {
  handleError: fn(),
});
await mockModule('#/core/settings/index.server.js', {
  getEnabledCurrencies: fn().mockResolvedValue(['USD', 'EUR']),
  isValidCurrencyCode: fn((code) => /^[A-Z]{3}$/.test(code)),
});
await mockModule('#/core/currency/index.server.js', {
  setCurrencyCookie: fn((response, currency) =>
    response.headers.append('Set-Cookie', `currency=${currency}; Path=/`)
  ),
});
await mockModule('#/core/storefront/page-context.server.js', {
  parseReturnTo: (formData, fallback = '/') => {
    const returnTo = formData.get('returnTo')?.toString();
    if (!returnTo || !returnTo.startsWith('/') || returnTo.startsWith('//')) {
      return fallback;
    }
    return returnTo;
  },
});
await mockModule('#/core/cart/index.server.js', {
  getCart: fn(),
  setCartCurrency: fn(),
});

const { handleError } = await import('#/libs/error/index.server.js');
const { getCart, setCartCurrency } =
  await import('#/core/cart/index.server.js');
const { fetchApp } = await import('#/test/helpers/router.js');

function switchCurrency(currency, cookie = 'cart_token=tok_1') {
  const body = new FormData();
  body.set('currency', currency);
  body.set('returnTo', '/');
  return fetchApp('/api/set-currency', {
    method: 'POST',
    headers: { cookie },
    body,
  });
}

describe('POST /api/set-currency', () => {
  beforeEach(() => {
    clearAllMocks();
  });

  it('set-currency sets cookie for enabled currency', async () => {
    const response = await switchCurrency('eur', '');

    expect(response.status).toBe(302);
    expect(response.headers.get('Location')).toBe('/');
    expect(response.headers.get('Set-Cookie')).toBe('currency=EUR; Path=/');
  });

  it('ignores a currency the shop does not enable', async () => {
    const response = await switchCurrency('GBP');

    expect(response.status).toBe(302);
    expect(response.headers.get('Set-Cookie')).toBeNull();
    expect(getCart).not.toHaveBeenCalled();
  });

  it('reprices the cart into the chosen currency', async () => {
    getCart.mockResolvedValue({ id: 'cart_1', currency: 'USD' });

    const response = await switchCurrency('EUR');

    expect(setCartCurrency).toHaveBeenCalledWith('cart_1', 'EUR');
    expect(response.headers.get('Set-Cookie')).toBe('currency=EUR; Path=/');
  });

  it('keeps the cart currency when items have no price there', async () => {
    getCart.mockResolvedValue({ id: 'cart_1', currency: 'USD' });
    setCartCurrency.mockRejectedValue(new Error('PRICE_NOT_FOUND'));

    const response = await switchCurrency('EUR');

    expect(response.status).toBe(302);
    expect(response.headers.get('Set-Cookie')).toBe('currency=EUR; Path=/');
    expect(handleError).not.toHaveBeenCalled();
  });

  it('still saves the preference when repricing fails unexpectedly', async () => {
    getCart.mockRejectedValue(new Error('db down'));

    const response = await switchCurrency('EUR');

    expect(response.status).toBe(302);
    expect(response.headers.get('Set-Cookie')).toBe('currency=EUR; Path=/');
    expect(handleError).toHaveBeenCalled();
  });

  it('skips the cart lookup without a cart cookie', async () => {
    await switchCurrency('EUR', '');
    expect(getCart).not.toHaveBeenCalled();
  });
});
