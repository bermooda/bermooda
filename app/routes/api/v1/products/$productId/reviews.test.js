import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { __resetRateLimits } from '#/utils/rate-limit/index.server.js';
import { Review } from '#/libs/db/schema/index.server.js';

import { db, resetDatabase } from '#/test/helpers/db.js';
import { clearAllMocks, fn, mockModule } from '#/test/helpers/mock.js';
import { insertCustomer, insertProduct } from '#/test/helpers/rows.js';

await mockModule(
  '#/libs/auth/customer/index.server.js',
  { getCustomerSession: fn() },
  { actual: true }
);

const { getCustomerSession } =
  await import('#/libs/auth/customer/index.server.js');
const { createApiKey } = await import('#/core/api-keys/index.server.js');
const { fetchApp } = await import('#/test/helpers/router.js');

describe('POST /api/v1/products/:productId/reviews', () => {
  let product;
  let customer;

  beforeEach(async () => {
    await resetDatabase();
    __resetRateLimits();
    clearAllMocks();
    getCustomerSession.mockResolvedValue(null);
    product = await insertProduct();
    customer = await insertCustomer({ name: 'Ada', email: 'ada@example.com' });
  });

  /** @param {object} [json] @param {Record<string, string>} [headers] */
  const send = (json = {}, headers = {}) =>
    fetchApp(`/api/v1/products/${product.id}/reviews`, {
      json: { customerId: customer.id, rating: 5, body: 'Great', ...json },
      headers,
    });

  it('refuses a customer id without proof', async () => {
    const response = await send();

    expect(response.status).toBe(403);
    expect((await response.json()).code).toBe('CUSTOMER_NOT_AUTHORIZED');
    expect(await db.$count(Review)).toBe(0);
  });

  it('refuses another signed-in customer', async () => {
    const other = await insertCustomer();
    getCustomerSession.mockResolvedValue({ user: { id: other.id } });

    expect((await send()).status).toBe(403);
    expect(await db.$count(Review)).toBe(0);
  });

  it("accepts the customer's own session, and answers without the email", async () => {
    getCustomerSession.mockResolvedValue({ user: { id: customer.id } });

    const response = await send();

    expect(response.status).toBe(201);
    const { review } = await response.json();
    expect(review.customer).toEqual({ id: customer.id, name: 'Ada' });
    expect(JSON.stringify(review)).not.toContain('ada@example.com');
    expect(await db.$count(Review)).toBe(1);
  });

  it('accepts an API key that can write orders, and no other', async () => {
    const headersFor = async (scope) => {
      const { key } = await createApiKey({ label: 'Server', scopes: [scope] });
      return { Authorization: `Bearer ${key}` };
    };

    expect((await send({}, await headersFor('products:write'))).status).toBe(
      403
    );
    expect((await send({}, await headersFor('orders:write'))).status).toBe(201);
  });

  it('still needs a customer id', async () => {
    const response = await send({ customerId: undefined });

    expect(response.status).toBe(400);
    expect((await response.json()).code).toBe('CUSTOMER_ID_REQUIRED');
  });
});
