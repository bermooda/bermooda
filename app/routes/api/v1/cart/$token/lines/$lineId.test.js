import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { clearAllMocks, fn, mockModule } from '#/test/helpers/mock.js';

await mockModule(
  '#/core/cart/index.server.js',
  {
    getCart: fn(),
    removeLine: fn(),
    updateQuantity: fn(),
  },
  { actual: true }
);

const { getCart, removeLine, updateQuantity } =
  await import('#/core/cart/index.server.js');
const { fetchApp } = await import('#/test/helpers/router.js');

const PATH = '/api/v1/cart/tok_1/lines/line_1';
const lineNotFound = () =>
  Object.assign(new Error('Cart line not found'), {
    code: 'LINE_NOT_FOUND',
    status: 404,
  });

beforeEach(() => {
  clearAllMocks();
  getCart.mockResolvedValue({ id: 'cart_1', token: 'tok_1', lines: [] });
});

describe('/api/v1/cart/:token/lines/:lineId', () => {
  it('removes the line and returns the cart', async () => {
    const response = await fetchApp(PATH, { method: 'DELETE' });

    expect(response.status).toBe(200);
    expect(removeLine).toHaveBeenCalledWith('cart_1', 'line_1');
    await expect(response.json()).resolves.toMatchObject({
      cart: { id: 'cart_1' },
    });
  });

  it('updates the quantity', async () => {
    const response = await fetchApp(PATH, {
      method: 'PATCH',
      json: { quantity: 3 },
    });

    expect(response.status).toBe(200);
    expect(updateQuantity).toHaveBeenCalledWith('cart_1', 'line_1', 3);
  });

  for (const [method, json, fn] of [
    ['DELETE', undefined, removeLine],
    ['PATCH', { quantity: 3 }, updateQuantity],
  ]) {
    it(`answers 404 to ${method} on a line not in the cart`, async () => {
      fn.mockRejectedValue(lineNotFound());

      const response = await fetchApp(PATH, { method, json });

      expect(response.status).toBe(404);
      await expect(response.json()).resolves.toEqual({
        error: 'Cart line not found',
        code: 'LINE_NOT_FOUND',
      });
    });
  }
});
