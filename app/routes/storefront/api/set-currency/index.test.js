import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('#/core/storefront/page-context.server.js', () => ({
  parseReturnTo: (formData, fallback = '/') => {
    const returnTo = formData.get('returnTo')?.toString();
    if (!returnTo || !returnTo.startsWith('/') || returnTo.startsWith('//')) {
      return fallback;
    }
    return returnTo;
  },
}));

vi.mock('#/core/currency/index.server.js', () => ({
  setCurrencyCookie: vi.fn((response, currency) =>
    response.headers.append('Set-Cookie', `currency=${currency}; Path=/`)
  ),
}));

vi.mock('#/core/cart/index.server.js', () => ({
  getCart: vi.fn(),
  setCartCurrency: vi.fn(),
}));

vi.mock('#/libs/error/index.server.js', () => ({
  handleError: vi.fn(),
}));

vi.mock('#/core/settings/index.server.js', () => ({
  getEnabledCurrencies: vi.fn().mockResolvedValue(['USD', 'EUR']),
  isValidCurrencyCode: vi.fn((code) => /^[A-Z]{3}$/.test(code)),
}));

import { handleError } from '#/libs/error/index.server.js';
import { getCart, setCartCurrency } from '#/core/cart/index.server.js';

import { fetchApp } from '#/test/helpers/router.js';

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
    vi.clearAllMocks();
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
