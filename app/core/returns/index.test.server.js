// app/core/returns/index.test.server.js

import { beforeEach, describe, it } from 'node:test';

import { eq } from 'drizzle-orm';
import { expect } from 'remix/assert';

import {
  OrderLine,
  Return,
  ReturnLine,
} from '#/libs/db/schema/index.server.js';

import { db, resetDatabase } from '#/test/helpers/db.js';
import { expectCalledWith, match, matching } from '#/test/helpers/expect.js';
import { clearAllMocks, fn, mockModule } from '#/test/helpers/mock.js';
import {
  insertCustomer,
  insertOrder,
  insertRow,
  insertVariant,
} from '#/test/helpers/rows.js';
await mockModule('#/utils/logger.server.js', {
  default: { info: fn(), error: fn(), warn: fn() },
});
await mockModule('#/core/events/job.server.js', { queueEmit: fn() });
await mockModule('#/core/inventory/index.server.js', {
  incrementInventory: fn(),
});
await mockModule(
  '#/core/orders/refunds.server.js',
  { createRefund: fn() },
  { actual: true }
);
await mockModule('#/core/store-credit/index.server.js', {
  issueStoreCredit: fn(),
});

const { queueEmit } = await import('#/core/events/job.server.js');
const { incrementInventory } = await import('#/core/inventory/index.server.js');
const { createRefund } = await import('#/core/orders/refunds.server.js');
const {
  approveReturn,
  buildReturnWhere,
  cancelReturn,
  computeReturnAmountCents,
  completeReturn,
  getReturn,
  listReturns,
  parseCompleteReturnInput,
  parseRequestReturnInput,
  parseReturnLinesFromForm,
  parseReturnLinesInput,
  parseReturnListParams,
  receiveReturn,
  requestReturn,
  serializeReturn,
} = await import('#/core/returns/index.server.js');
const { issueStoreCredit } =
  await import('#/core/store-credit/index.server.js');

const RETURN_RECORD = {
  id: 'ret-1',
  orderId: 'order-1',
  customerId: 'cust-1',
  status: 'requested',
  reason: 'Too small',
  resolution: null,
  storeCreditCents: null,
  createdAt: new Date('2026-01-01T00:00:00.000Z'),
  updatedAt: new Date('2026-01-01T00:00:00.000Z'),
  order: { orderNumber: '1001', email: 'a@example.com', customerId: 'cust-1' },
  lines: [
    {
      id: 'rl-1',
      orderLineId: 'line-1',
      quantity: 1,
      restocked: false,
      orderLine: {
        title: 'Shirt',
        sku: 'SH-1',
        priceCents: 1000,
        variantId: 'var-1',
      },
    },
  ],
};

describe('returns helpers', () => {
  it('parseReturnListParams applies defaults and caps limit', () => {
    expect(parseReturnListParams(new URLSearchParams())).toEqual({
      page: 1,
      limit: 20,
    });
    expect(parseReturnListParams(new URLSearchParams('limit=999'))).toEqual({
      page: 1,
      limit: 100,
    });
    expect(
      parseReturnListParams(new URLSearchParams('status=requested&orderId=o1'))
    ).toEqual({
      page: 1,
      limit: 20,
      status: 'requested',
      orderId: 'o1',
    });
  });

  it('parseReturnListParams rejects invalid status', () => {
    expect(() =>
      parseReturnListParams(new URLSearchParams('status=invalid'))
    ).toThrow('Invalid return status filter.');
  });

  it('buildReturnWhere maps filters', () => {
    expect(buildReturnWhere({ orderId: 'o1', status: 'requested' })).toEqual({
      orderId: 'o1',
      status: 'requested',
    });
  });

  it('parseReturnLinesInput validates lines', () => {
    expect(parseReturnLinesInput([{ orderLineId: 'l1', quantity: 1 }])).toEqual(
      [{ orderLineId: 'l1', quantity: 1 }]
    );
    expect(() => parseReturnLinesInput([])).toThrow(
      'Return lines are required.'
    );
  });

  it('parseRequestReturnInput normalizes reason and lines', () => {
    expect(
      parseRequestReturnInput({
        reason: '  damaged ',
        lines: [{ orderLineId: 'l1', quantity: '2' }],
      })
    ).toEqual({
      reason: 'damaged',
      lines: [{ orderLineId: 'l1', quantity: 2 }],
    });
  });

  it('parseReturnLinesFromForm reads qty fields', () => {
    const formData = new FormData();
    formData.set('qty-line-1', '2');
    formData.set('qty-line-2', '0');
    expect(parseReturnLinesFromForm(formData)).toEqual([
      { orderLineId: 'line-1', quantity: 2 },
    ]);
  });

  it('parseCompleteReturnInput validates refund amount', () => {
    expect(parseCompleteReturnInput({ resolution: 'refund' })).toEqual({
      resolution: 'refund',
      refundAmountCents: undefined,
    });
    for (const refundAmountCents of [-1, 0, 10.5, '10.5', 'ten', NaN]) {
      expect(() => parseCompleteReturnInput({ refundAmountCents })).toThrow(
        'refundAmountCents must be a positive whole number of cents.'
      );
    }
  });

  it('computeReturnAmountCents sums line totals', () => {
    expect(
      computeReturnAmountCents([
        { quantity: 2, orderLine: { priceCents: 500 } },
        { quantity: 1, orderLine: { priceCents: 1000 } },
      ])
    ).toBe(2000);
  });

  it('serializeReturn formats dates and nested lines', () => {
    const serialized = serializeReturn(RETURN_RECORD);
    expect(serialized.createdAt).toBe('2026-01-01T00:00:00.000Z');
    expect(serialized.lines[0].title).toBe('Shirt');
  });
});

/**
 * An order (2 × a variant at 1000) with a return of one of them.
 *
 * @param {Partial<typeof Return.$inferInsert>} [returnValues]
 * @param {{ withVariant?: boolean, customer?: boolean }} [options]
 */
async function insertReturn(
  returnValues = {},
  { withVariant = true, customer = true } = {}
) {
  const customerId = customer ? (await insertCustomer()).id : null;
  const variant = withVariant ? await insertVariant() : null;
  const order = await insertOrder({ customerId });
  const line = await insertRow(OrderLine, {
    orderId: order.id,
    variantId: variant?.id ?? null,
    title: 'Shirt',
    sku: 'SH-1',
    quantity: 2,
    priceCents: 1000,
    totalCents: 2000,
  });
  const record = await insertRow(Return, {
    orderId: order.id,
    customerId,
    reason: 'Too small',
    status: 'requested',
    ...returnValues,
  });
  await insertRow(ReturnLine, {
    returnId: record.id,
    orderLineId: line.id,
    quantity: 1,
  });
  return { order, line, variant, record, customerId };
}

/** @param {string} id */
function storedReturn(id) {
  return db.query.return.findFirst({ where: { id } });
}

describe('returns workflows', () => {
  beforeEach(async () => {
    await resetDatabase();
    clearAllMocks();
  });

  it('requestReturn creates return with lines', async () => {
    const { order, line, customerId } = await insertReturn();

    const result = await requestReturn(order.id, {
      customerId,
      reason: 'Too big',
      lines: [{ orderLineId: line.id, quantity: 1 }],
    });

    expect(result).toMatchObject({
      orderId: order.id,
      customerId,
      reason: 'Too big',
      status: 'requested',
    });
    expect(result.lines).toHaveLength(1);
    expectCalledWith(queueEmit, 'return.requested', match.any(Object));
  });

  it('requestReturn rejects invalid quantity', async () => {
    const { order, line } = await insertReturn();
    await db
      .update(OrderLine)
      .set({ returnedQuantity: 1 })
      .where(eq(OrderLine.id, line.id));

    await expect(
      requestReturn(order.id, {
        lines: [{ orderLineId: line.id, quantity: 2 }],
      })
    ).rejects.toMatchObject({ code: 'INVALID_RETURN_QUANTITY' });
  });

  it('getReturn throws NOT_FOUND for missing return', async () => {
    await expect(getReturn('missing')).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });

  it('listReturns returns paginated payload', async () => {
    const { record } = await insertReturn();
    await insertReturn({ status: 'approved' });

    const result = await listReturns({
      page: 1,
      limit: 20,
      status: 'requested',
    });

    expect(result.returns.map((r) => r.id)).toEqual([record.id]);
    expect(result.total).toBe(1);
    expect(result.totalPages).toBe(1);
  });

  it('approveReturn updates status', async () => {
    const { record } = await insertReturn();

    const result = await approveReturn(record.id, { resolution: 'refund' });

    expect(result).toMatchObject({ status: 'approved', resolution: 'refund' });
    expectCalledWith(queueEmit, 'return.approved', match.any(Object));
  });

  it('receiveReturn restocks inventory and counts the returned quantity', async () => {
    const { record, line, variant } = await insertReturn({
      status: 'approved',
    });

    const result = await receiveReturn(record.id);

    expect(result.status).toBe('received');
    const [items, txArg] = incrementInventory.mock.calls[0].arguments;
    expect(items).toEqual([{ variantId: variant.id, quantity: 1 }]);
    expect(txArg).not.toBe(db);
    const stored = await db.query.orderLine.findFirst({
      where: { id: line.id },
    });
    expect(stored?.returnedQuantity).toBe(1);
    const [returnLine] = await db.query.returnLine.findMany();
    expect(returnLine.restocked).toBe(true);
    expectCalledWith(queueEmit, 'return.received', match.any(Object));
    expectCalledWith(queueEmit, 'order.returned', match.any(Object));
  });

  it('completeReturn issues refund without inventory restore', async () => {
    const { record, order } = await insertReturn({
      status: 'received',
      resolution: 'refund',
    });

    await completeReturn(record.id);

    expect(createRefund).toHaveBeenCalledWith(order.id, {
      amountCents: 1000,
      reason: `Return ${record.id}`,
      restoreInventory: false,
    });
    expect((await storedReturn(record.id))?.status).toBe('refunded');
  });

  it('completeReturn issues store credit', async () => {
    const { record, customerId } = await insertReturn({
      status: 'received',
      resolution: 'store_credit',
    });

    const result = await completeReturn(record.id, {
      resolution: 'store_credit',
      refundAmountCents: 500,
    });

    const [creditCustomer, credit, txArg] =
      issueStoreCredit.mock.calls[0].arguments;
    expect(creditCustomer).toBe(customerId);
    expect(credit).toMatchObject({ amountCents: 500, referenceType: 'return' });
    expect(txArg).not.toBe(db);
    expect(result).toMatchObject({
      status: 'refunded',
      resolution: 'store_credit',
      storeCreditCents: 500,
    });
  });

  it('cancelReturn cancels requested return', async () => {
    const { record } = await insertReturn();

    const result = await cancelReturn(record.id);
    expect(result.status).toBe('cancelled');
  });
});

describe('returns edge cases', () => {
  beforeEach(async () => {
    await resetDatabase();
    clearAllMocks();
  });

  it('parseReturnListParams keeps order and customer filters', () => {
    expect(
      parseReturnListParams({ orderId: ' o1 ', customerId: ' c1 ' })
    ).toMatchObject({ orderId: 'o1', customerId: 'c1' });
    expect(buildReturnWhere({ customerId: 'c1' })).toEqual({
      customerId: 'c1',
    });
    expect(buildReturnWhere()).toEqual({});
  });

  it('parseReturnLinesInput parses string quantities and rejects bad lines', () => {
    expect(
      parseReturnLinesInput([{ orderLineId: 'l1', quantity: '2' }])
    ).toEqual([{ orderLineId: 'l1', quantity: 2 }]);
    expect(() => parseReturnLinesInput([{ quantity: 1 }])).toThrow(
      matching({ code: 'INVALID_RETURN_LINE' })
    );
    expect(() => parseReturnLinesInput([{ orderLineId: 'l1' }])).not.toThrow();
    expect(() => parseReturnLinesInput('x')).toThrow(
      matching({ code: 'RETURN_LINES_REQUIRED' })
    );
  });

  it('parseCompleteReturnInput parses strings and rejects bad input', () => {
    expect(parseCompleteReturnInput({ refundAmountCents: '250' })).toEqual({
      resolution: undefined,
      refundAmountCents: 250,
    });
    expect(parseCompleteReturnInput({ refundAmountCents: '' })).toEqual({
      resolution: undefined,
      refundAmountCents: undefined,
    });
    expect(parseCompleteReturnInput()).toEqual({
      resolution: undefined,
      refundAmountCents: undefined,
    });
    expect(() => parseCompleteReturnInput({ resolution: 'gift' })).toThrow(
      matching({ code: 'INVALID_RESOLUTION' })
    );
    expect(() => parseCompleteReturnInput({ refundAmountCents: -1 })).toThrow(
      matching({ code: 'INVALID_REFUND_AMOUNT' })
    );
  });

  it('computeReturnAmountCents counts lines without a price as zero', () => {
    expect(computeReturnAmountCents([{ quantity: 3 }])).toBe(0);
  });

  it('serializeReturn fills nulls for a bare record', () => {
    expect(
      serializeReturn({
        id: 'r1',
        orderId: 'o1',
        status: 'requested',
        createdAt: '2026-01-01',
        updatedAt: '2026-01-02',
        order: { orderNumber: '7' },
        lines: [{ id: 'l1', orderLineId: 'ol1', quantity: 1 }],
      })
    ).toEqual({
      id: 'r1',
      orderId: 'o1',
      customerId: null,
      status: 'requested',
      reason: null,
      resolution: null,
      storeCreditCents: null,
      createdAt: '2026-01-01',
      updatedAt: '2026-01-02',
      order: { id: 'o1', orderNumber: '7', email: null },
      lines: [
        {
          id: 'l1',
          orderLineId: 'ol1',
          quantity: 1,
          restocked: false,
          title: null,
          sku: null,
          priceCents: null,
        },
      ],
    });
    expect(serializeReturn({ id: 'r2' }).lines).toEqual([]);
  });

  it('requestReturn refuses an unknown order, another customer and bad lines', async () => {
    const { order, line } = await insertReturn();
    const lines = [{ orderLineId: line.id, quantity: 1 }];

    await expect(requestReturn('nope', { lines })).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
    await expect(
      requestReturn(order.id, {
        customerId: (await insertCustomer()).id,
        lines,
      })
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(
      requestReturn(order.id, {
        lines: [{ orderLineId: 'line-9', quantity: 1 }],
      })
    ).rejects.toMatchObject({ code: 'INVALID_ORDER_LINE' });
  });

  it('requestReturn falls back to no customer and no reason', async () => {
    const { order, line } = await insertReturn({}, { customer: false });

    const result = await requestReturn(order.id, {
      lines: [{ orderLineId: line.id, quantity: 1 }],
    });

    expect(await storedReturn(result.id)).toMatchObject({
      orderId: order.id,
      customerId: null,
      reason: null,
      status: 'requested',
    });
  });

  it('approveReturn checks the status and resolution and keeps a stored one', async () => {
    const approved = await insertReturn({ status: 'approved' });
    await expect(approveReturn(approved.record.id)).rejects.toMatchObject({
      code: 'INVALID_RETURN_STATUS',
    });

    const requested = await insertReturn({ resolution: 'exchange' });
    await expect(
      approveReturn(requested.record.id, { resolution: 'gift' })
    ).rejects.toMatchObject({ code: 'INVALID_RESOLUTION' });

    const result = await approveReturn(requested.record.id);
    expect(result).toMatchObject({
      status: 'approved',
      resolution: 'exchange',
    });
  });

  it('receiveReturn refuses a return that is not approved', async () => {
    const { record } = await insertReturn();
    await expect(receiveReturn(record.id)).rejects.toMatchObject({
      code: 'INVALID_RETURN_STATUS',
    });
  });

  it('receiveReturn skips inventory when no line has a variant', async () => {
    const { record } = await insertReturn(
      { status: 'approved' },
      { withVariant: false }
    );

    await receiveReturn(record.id);

    expect(incrementInventory).toHaveBeenCalledTimes(0);
    const [returnLine] = await db.query.returnLine.findMany();
    expect(returnLine.restocked).toBe(true);
  });

  it('completeReturn checks the status and the stored resolution', async () => {
    const requested = await insertReturn();
    await expect(completeReturn(requested.record.id)).rejects.toMatchObject({
      code: 'INVALID_RETURN_STATUS',
    });

    const gift = await insertReturn({ status: 'received', resolution: 'gift' });
    await expect(completeReturn(gift.record.id)).rejects.toMatchObject({
      code: 'INVALID_RESOLUTION',
    });
  });

  it('completeReturn marks an exchange without money', async () => {
    const { record } = await insertReturn({
      status: 'received',
      resolution: 'exchange',
    });

    await completeReturn(record.id);

    expect(await storedReturn(record.id)).toMatchObject({
      status: 'exchanged',
      resolution: 'exchange',
    });
    expect(createRefund).toHaveBeenCalledTimes(0);
    expect(issueStoreCredit).toHaveBeenCalledTimes(0);
  });

  it('completeReturn refunds by default and needs a customer for store credit', async () => {
    const refund = await insertReturn({ status: 'received' });
    await completeReturn(refund.record.id);
    expectCalledWith(
      createRefund,
      refund.order.id,
      match.objectContaining({ amountCents: 1000 })
    );

    const guest = await insertReturn(
      { status: 'received' },
      { customer: false }
    );
    await expect(
      completeReturn(guest.record.id, { resolution: 'store_credit' })
    ).rejects.toMatchObject({ code: 'CUSTOMER_REQUIRED_FOR_STORE_CREDIT' });
  });

  it('completeReturn credits a reason-less return as "Return credit"', async () => {
    const { record, customerId } = await insertReturn({
      status: 'received',
      reason: null,
    });

    await completeReturn(record.id, { resolution: 'store_credit' });

    const [creditCustomer, credit] = issueStoreCredit.mock.calls[0].arguments;
    expect(creditCustomer).toBe(customerId);
    expect(credit).toMatchObject({
      reason: 'Return credit',
      amountCents: 1000,
    });
  });

  it('cancelReturn refuses a received return', async () => {
    const { record } = await insertReturn({ status: 'received' });
    await expect(cancelReturn(record.id)).rejects.toMatchObject({
      code: 'INVALID_RETURN_STATUS',
    });
  });

  it('listReturns takes parsed paging as is', async () => {
    await insertReturn();

    const result = await listReturns({ page: 2, limit: 5, status: 'nope' });

    expect(result).toMatchObject({ returns: [], page: 2, limit: 5, total: 0 });
  });
});
