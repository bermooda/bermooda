import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { expectCalledWith, match } from '#/test/helpers/expect.js';
import { clearAllMocks, fn, mockModule } from '#/test/helpers/mock.js';

await mockModule('#/core/channels/index.server.js', {
  resolveChannelFromRequest: fn(),
});
await mockModule('#/core/cart/index.server.js', {
  createCart: fn(),
  getCart: fn(),
  addLine: fn(),
  removeLine: fn(),
  setCartCurrency: fn(),
  updateQuantity: fn(),
});
await mockModule('#/core/currency/index.server.js', {
  getRequestCurrency: fn().mockResolvedValue('USD'),
});
await mockModule('#/libs/auth/customer/index.server.js', {
  getCustomerSession: fn().mockResolvedValue(null),
});
await mockModule('#/core/themes/index.server.js', {
  preloadStorefrontTheme: fn().mockResolvedValue('default'),
  getSlotBlocksMap: fn().mockResolvedValue({}),
  getRegisteredTheme: fn().mockReturnValue(null),
  loadThemeSettings: fn().mockResolvedValue({}),
});
await mockModule('#/core/i18n/index.server.js', {
  getRequestLocale: fn().mockResolvedValue('en'),
});

const { addLine, createCart, getCart, setCartCurrency } =
  await import('#/core/cart/index.server.js');
const { resolveChannelFromRequest } =
  await import('#/core/channels/index.server.js');
const { cartPageAction, loadCartPage } =
  await import('#/core/storefront/cart.server.js');

describe('cartPageAction', () => {
  beforeEach(() => {
    clearAllMocks();
    resolveChannelFromRequest.mockResolvedValue({ id: 'ch_1' });
  });

  it('creates cart and adds line on intent=add', async () => {
    createCart.mockResolvedValue({ id: 'cart_1', token: 'tok_new' });
    getCart.mockResolvedValue(null);
    addLine.mockResolvedValue({ id: 'line_1' });

    const form = new FormData();
    form.set('intent', 'add');
    form.set('variantId', 'var_1');
    form.set('quantity', '2');

    const request = new Request('http://localhost/cart', {
      method: 'POST',
      body: form,
    });

    const response = await cartPageAction({ request });
    expect(response.status).toBe(302);
    expect(resolveChannelFromRequest).toHaveBeenCalledWith(request);
    expect(createCart).toHaveBeenCalledWith({
      currency: 'USD',
      customerId: undefined,
      salesChannelId: 'ch_1',
    });
    expectCalledWith(
      addLine,
      'cart_1',
      'var_1',
      2,
      match.objectContaining({ currency: 'USD', locale: 'en' })
    );
    expect(response.headers.get('Set-Cookie')).toContain('cart_token=tok_new');
  });

  function addRequest() {
    const form = new FormData();
    form.set('intent', 'add');
    form.set('variantId', 'var_1');
    return new Request('http://localhost/cart', {
      method: 'POST',
      headers: { cookie: 'cart_token=tok_1' },
      body: form,
    });
  }

  it('moves an existing cart to the request currency before adding', async () => {
    getCart.mockResolvedValue({
      id: 'cart_1',
      token: 'tok_1',
      currency: 'EUR',
    });
    setCartCurrency.mockResolvedValue({ id: 'cart_1', currency: 'USD' });
    addLine.mockResolvedValue({ id: 'line_1' });

    const response = await cartPageAction({ request: addRequest() });

    expect(setCartCurrency).toHaveBeenCalledWith('cart_1', 'USD');
    expectCalledWith(
      addLine,
      'cart_1',
      'var_1',
      1,
      match.objectContaining({ currency: 'USD' })
    );
    expect(response.status).toBe(302);
  });

  it('explains when cart items have no price in the new currency', async () => {
    getCart.mockResolvedValue({
      id: 'cart_1',
      token: 'tok_1',
      currency: 'EUR',
    });
    setCartCurrency.mockRejectedValue(new Error('PRICE_NOT_FOUND'));

    const result = await cartPageAction({ request: addRequest() });

    expect(result.error).toMatch(/aren't available in USD.*back to EUR/);
    expect(addLine).not.toHaveBeenCalled();
  });

  it('leaves a cart already in the request currency alone', async () => {
    getCart.mockResolvedValue({
      id: 'cart_1',
      token: 'tok_1',
      currency: 'USD',
    });
    addLine.mockResolvedValue({ id: 'line_1' });

    await cartPageAction({ request: addRequest() });

    expect(setCartCurrency).not.toHaveBeenCalled();
    expect(addLine).toHaveBeenCalled();
  });
});

describe('loadCartPage', () => {
  it('labels the cart with its own currency', async () => {
    getCart.mockResolvedValue({ id: 'cart_1', currency: 'EUR', lines: [] });

    const data = await loadCartPage({
      request: new Request('http://localhost/cart', {
        headers: { cookie: 'cart_token=tok_1' },
      }),
    });

    expect(data.currency).toBe('EUR');
  });

  it('falls back to the request currency without a cart', async () => {
    getCart.mockResolvedValue(null);

    const data = await loadCartPage({
      request: new Request('http://localhost/cart'),
    });

    expect(data.currency).toBe('USD');
  });
});
