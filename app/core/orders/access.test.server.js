import { afterEach, beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { clearAllMocks, fn, mockModule } from '#/test/helpers/mock.js';

await mockModule('#/libs/auth/customer/index.server.js', {
  getCustomerSession: fn(),
});

const { getCustomerSession } =
  await import('#/libs/auth/customer/index.server.js');
const {
  appendOrderAccessCookie,
  canViewOrderConfirmation,
  orderConfirmationPathWithKey,
} = await import('#/core/orders/access.server.js');

const order = { id: 'ord_1', orderNumber: 'ORD-1', customerId: 'cus_1' };
const other = { id: 'ord_2', orderNumber: 'ORD-2', customerId: 'cus_2' };

/** The request of a browser that has the cookie `source` was given. */
function requestWithCookie(source, path = '/thank-you/ORD-1') {
  const headers = new Headers();
  appendOrderAccessCookie(headers, source);
  return new Request(`http://shop.test${path}`, {
    headers: { cookie: headers.get('Set-Cookie').split(';')[0] },
  });
}

const secret = process.env.BETTER_AUTH_SECRET;

describe('order confirmation access', () => {
  beforeEach(() => {
    clearAllMocks();
    getCustomerSession.mockResolvedValue(null);
    process.env.BETTER_AUTH_SECRET = 'test-secret';
  });
  afterEach(() => {
    if (secret === undefined) delete process.env.BETTER_AUTH_SECRET;
    else process.env.BETTER_AUTH_SECRET = secret;
  });

  it('is refused to someone who only knows the order number', async () => {
    const request = new Request('http://shop.test/thank-you/ORD-1');

    expect(await canViewOrderConfirmation(request, order)).toBe(false);
  });

  it('is granted to the browser that placed the order, for that order', async () => {
    expect(
      await canViewOrderConfirmation(requestWithCookie(order), order)
    ).toBe(true);
    expect(
      await canViewOrderConfirmation(requestWithCookie(other), order)
    ).toBe(false);
  });

  it('limits the cookie to the order and hides it from scripts', () => {
    const headers = new Headers();
    appendOrderAccessCookie(headers, order);

    expect(headers.get('Set-Cookie')).toMatch(/Path=\/thank-you\/ORD-1;/);
    expect(headers.get('Set-Cookie')).toMatch(/HttpOnly/);
  });

  it('is granted to a link with the order key, not to a changed one', async () => {
    const url = `http://shop.test${orderConfirmationPathWithKey(order)}`;

    expect(await canViewOrderConfirmation(new Request(url), order)).toBe(true);
    expect(await canViewOrderConfirmation(new Request(url), other)).toBe(false);
    expect(await canViewOrderConfirmation(new Request(`${url}x`), order)).toBe(
      false
    );
  });

  it("is granted to the order's signed-in customer only", async () => {
    const request = new Request('http://shop.test/thank-you/ORD-1');
    getCustomerSession.mockResolvedValue({ user: { id: 'cus_1' } });

    expect(await canViewOrderConfirmation(request, order)).toBe(true);
    expect(await canViewOrderConfirmation(request, other)).toBe(false);
    expect(
      await canViewOrderConfirmation(request, { ...order, customerId: null })
    ).toBe(false);
  });

  it('works without BETTER_AUTH_SECRET', async () => {
    delete process.env.BETTER_AUTH_SECRET;

    expect(
      await canViewOrderConfirmation(requestWithCookie(order), order)
    ).toBe(true);
    expect(
      await canViewOrderConfirmation(requestWithCookie(other), order)
    ).toBe(false);
  });
});
