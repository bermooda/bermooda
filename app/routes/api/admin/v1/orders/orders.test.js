// The admin API's refunds and order cancellation, through the whole router
// and against the real database.

import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { Return } from '#/libs/db/schema/index.server.js';

import { db, resetDatabase } from '#/test/helpers/db.js';
import { clearAllMocks, fn, mockModule } from '#/test/helpers/mock.js';
import { insertOrder, insertRow } from '#/test/helpers/rows.js';

await mockModule('#/core/events/job.server.js', { queueEmit: fn() });
await mockModule(
  '#/core/api-keys/index.server.js',
  {
    validateApiKey: fn(async () => ({
      id: 'key-1',
      label: 'Test',
      scopes: ['admin'],
    })),
  },
  { actual: true }
);
await mockModule(
  '#/core/audit/index.server.js',
  { recordApiKeyAudit: fn() },
  { actual: true }
);

const { fetchApp } = await import('#/test/helpers/router.js');

/**
 * @param {string} path
 * @param {string} method
 * @param {object} body
 */
async function send(path, method, body) {
  const response = await fetchApp(`/api/admin/v1${path}`, {
    method,
    headers: {
      'Authorization': 'Bearer berm_test',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
  return { status: response.status, body: await response.json() };
}

beforeEach(async () => {
  await resetDatabase();
  clearAllMocks();
});

describe('POST /api/admin/v1/orders/:id/refunds', () => {
  it('creates a refund and refuses one that exceeds the payment', async () => {
    const order = await insertOrder({ status: 'paid', totalCents: 1000 });
    const path = `/orders/${order.id}/refunds`;

    const created = await send(path, 'POST', { amountCents: 600 });
    expect(created.status).toBe(201);
    expect(created.body.refund.status).toBe('succeeded');

    const refused = await send(path, 'POST', { amountCents: 600 });
    expect(refused.status).toBe(422);
    expect(refused.body).toEqual({
      error: "Only 400 cents of this order's payment can still be refunded.",
      code: 'REFUND_EXCEEDS_REMAINING',
    });
  });

  it('names the reason for other refusals', async () => {
    const unpaid = await insertOrder({ status: 'pending', totalCents: 1000 });
    const path = `/orders/${unpaid.id}/refunds`;

    const negative = await send(path, 'POST', { amountCents: -1 });
    expect([negative.status, negative.body.code]).toEqual([
      400,
      'INVALID_REFUND_AMOUNT',
    ]);
    const early = await send(path, 'POST', { amountCents: 1 });
    expect([early.status, early.body.code]).toEqual([422, 'ORDER_NOT_PAID']);
    const missing = await send('/orders/nope/refunds', 'POST', {
      amountCents: 1,
    });
    expect([missing.status, missing.body.code]).toEqual([
      404,
      'ORDER_NOT_FOUND',
    ]);
  });
});

describe('PATCH /api/admin/v1/orders/:id', () => {
  it('cancels an order for good', async () => {
    const order = await insertOrder({ status: 'paid' });
    const path = `/orders/${order.id}`;

    for (let i = 0; i < 2; i++) {
      const cancelled = await send(path, 'PATCH', { status: 'cancelled' });
      expect(cancelled.status).toBe(200);
      expect(cancelled.body.order.status).toBe('cancelled');
    }

    const reopened = await send(path, 'PATCH', { status: 'paid' });
    expect(reopened.status).toBe(422);
    expect(reopened.body.code).toBe('INVALID_ORDER_STATUS_TRANSITION');
  });
});

describe('POST /api/admin/v1/returns/:id/complete', () => {
  it('answers why the refund was not made and keeps the return open', async () => {
    const order = await insertOrder({ status: 'paid', totalCents: 1000 });
    const record = await insertRow(Return, {
      orderId: order.id,
      status: 'received',
    });
    const path = `/returns/${record.id}/complete`;

    const zero = await send(path, 'POST', { refundAmountCents: 0 });
    expect([zero.status, zero.body.code]).toEqual([
      400,
      'INVALID_REFUND_AMOUNT',
    ]);
    const tooMuch = await send(path, 'POST', { refundAmountCents: 1001 });
    expect([tooMuch.status, tooMuch.body.code]).toEqual([
      422,
      'REFUND_EXCEEDS_REMAINING',
    ]);
    expect((await db.query.return.findFirst())?.status).toBe('received');
  });
});
