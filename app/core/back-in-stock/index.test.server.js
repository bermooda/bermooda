// app/core/back-in-stock/index.test.server.js

import { beforeEach, describe, it } from 'node:test';

import { eq } from 'drizzle-orm';
import { expect } from 'remix/assert';

import { BackInStockSubscription } from '#/libs/db/schema/index.server.js';

import { db, resetDatabase } from '#/test/helpers/db.js';
import { expectCalledWith, match, matching } from '#/test/helpers/expect.js';
import { clearAllMocks, fn, mockModule } from '#/test/helpers/mock.js';
import { insertRow, insertVariant } from '#/test/helpers/rows.js';
await mockModule('#/utils/logger.server.js', {
  default: { info: fn(), error: fn() },
});
await mockModule('#/emails/index.server.jsx', {
  sendBackInStockEmail: fn(),
});
await mockModule('#/core/catalog/translations.server.js', {
  loadProductTitleMap: fn(),
});

const { containsFilter } = await import('#/libs/db/filters/index.server.js');
const {
  buildSubscriptionWhere,
  deleteBackInStockSubscription,
  getBackInStockSubscription,
  loadBackInStockAdminIndexData,
  listBackInStockSubscriptions,
  notifyBackInStockSubscribers,
  parseDeleteSubscriptionFromForm,
  parseSubscribeFromForm,
  parseSubscribeInput,
  parseSubscriptionListParams,
  registerBackInStockSubscribers,
  serializeBackInStockSubscription,
  subscribeBackInStock,
  SUBSCRIPTION_STATUSES,
} = await import('#/core/back-in-stock/index.server.js');
const { loadProductTitleMap } =
  await import('#/core/catalog/translations.server.js');
const { sendBackInStockEmail } = await import('#/emails/index.server.jsx');

beforeEach(async () => {
  await resetDatabase();
  clearAllMocks();
  loadProductTitleMap.mockResolvedValue(new Map());
});

/**
 * @param {string} variantId
 * @param {Partial<typeof BackInStockSubscription.$inferInsert>} [values]
 */
function insertSubscription(variantId, values = {}) {
  return insertRow(BackInStockSubscription, {
    variantId,
    email: 'buyer@example.com',
    ...values,
  });
}

describe('parseSubscriptionListParams', () => {
  it('parses pagination and filters', () => {
    const params = parseSubscriptionListParams(
      new URLSearchParams('page=2&limit=10&status=notified&variantId=v1&q=shop')
    );
    expect(params).toEqual({
      page: 2,
      limit: 10,
      status: 'notified',
      variantId: 'v1',
      q: 'shop',
    });
  });

  it('defaults status to pending', () => {
    expect(parseSubscriptionListParams({}).status).toBe('pending');
  });

  it('rejects invalid status filters', () => {
    expect(() => parseSubscriptionListParams({ status: 'bogus' })).toThrow(
      'Invalid subscription status filter'
    );
  });
});

describe('buildSubscriptionWhere', () => {
  it('filters pending subscriptions', () => {
    expect(buildSubscriptionWhere({ status: 'pending' })).toEqual({
      notifiedAt: { isNull: true },
    });
  });

  it('filters notified subscriptions', () => {
    expect(buildSubscriptionWhere({ status: 'notified' })).toEqual({
      notifiedAt: { isNotNull: true },
    });
  });

  it('searches by normalized email', () => {
    expect(buildSubscriptionWhere({ q: 'Shop@Example.com' })).toEqual({
      notifiedAt: { isNull: true },
      email: containsFilter('shop@example.com'),
    });
  });
});

describe('parseSubscribeInput', () => {
  it('normalizes subscribe payload', () => {
    expect(
      parseSubscribeInput({
        variantId: ' v1 ',
        email: ' Shop@Example.com ',
        customerId: ' cust-1 ',
      })
    ).toEqual({
      variantId: 'v1',
      email: 'shop@example.com',
      customerId: 'cust-1',
    });
  });

  it('requires email', () => {
    expect(() => parseSubscribeInput({ variantId: 'v1', email: '  ' })).toThrow(
      'Email is required'
    );
  });

  it('rejects malformed email', () => {
    expect(() =>
      parseSubscribeInput({ variantId: 'v1', email: 'not-an-email' })
    ).toThrow(matching(match.objectContaining({ code: 'EMAIL_INVALID' })));
  });
});

describe('parseSubscribeFromForm', () => {
  it('reads variant and email from form data', () => {
    const formData = new FormData();
    formData.set('variantId', 'v1');
    formData.set('email', 'buyer@example.com');

    expect(parseSubscribeFromForm(formData, { customerId: 'cust-1' })).toEqual({
      variantId: 'v1',
      email: 'buyer@example.com',
      customerId: 'cust-1',
    });
  });
});

describe('parseDeleteSubscriptionFromForm', () => {
  it('parses delete intent', () => {
    const formData = new FormData();
    formData.set('intent', 'delete');
    formData.set('id', 'sub-1');

    expect(parseDeleteSubscriptionFromForm(formData)).toEqual({ id: 'sub-1' });
  });
});

describe('serializeBackInStockSubscription', () => {
  it('formats subscription payload', () => {
    const createdAt = new Date('2026-01-01T12:00:00.000Z');
    expect(
      serializeBackInStockSubscription(
        {
          id: 'sub-1',
          variantId: 'v1',
          customerId: null,
          email: 'buyer@example.com',
          notifiedAt: null,
          createdAt,
          variant: { id: 'v1', sku: 'SKU-1', productId: 'prod-1' },
        },
        { productTitle: 'Blue shirt' }
      )
    ).toMatchObject({
      id: 'sub-1',
      email: 'buyer@example.com',
      variantSku: 'SKU-1',
      productTitle: 'Blue shirt',
      notifiedAt: null,
      createdAt: createdAt.toISOString(),
    });
  });
});

describe('subscribeBackInStock', () => {
  it('stores a normalized subscription once per variant and email', async () => {
    const variant = await insertVariant();
    const first = await subscribeBackInStock({
      variantId: variant.id,
      email: ' Shop@Example.com ',
    });
    await db
      .update(BackInStockSubscription)
      .set({ notifiedAt: new Date() })
      .where(eq(BackInStockSubscription.id, first.id));

    const again = await subscribeBackInStock({
      variantId: variant.id,
      email: 'shop@example.com',
    });

    expect(again).toMatchObject({
      id: first.id,
      email: 'shop@example.com',
      notifiedAt: null,
    });
    expect(await db.$count(BackInStockSubscription)).toBe(1);
  });

  it('throws when variant is missing', async () => {
    await expect(
      subscribeBackInStock({ variantId: 'missing', email: 'buyer@example.com' })
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});

describe('listBackInStockSubscriptions', () => {
  it('returns paginated serialized subscriptions', async () => {
    const variant = await insertVariant({ sku: 'SKU-1' });
    const pending = await insertSubscription(variant.id);
    await insertSubscription(variant.id, {
      email: 'done@example.com',
      notifiedAt: new Date(),
    });
    loadProductTitleMap.mockResolvedValue(
      new Map([[variant.productId, 'Blue shirt']])
    );

    const result = await listBackInStockSubscriptions({
      page: 1,
      limit: 20,
      status: 'pending',
    });

    expect(result.total).toBe(1);
    expect(result.subscriptions[0]).toMatchObject({
      id: pending.id,
      productTitle: 'Blue shirt',
    });
  });
});

describe('getBackInStockSubscription', () => {
  it('returns serialized subscription', async () => {
    const variant = await insertVariant();
    const subscription = await insertSubscription(variant.id);
    loadProductTitleMap.mockResolvedValue(
      new Map([[variant.productId, 'Blue shirt']])
    );

    const result = await getBackInStockSubscription(subscription.id);
    expect(result.productTitle).toBe('Blue shirt');
  });

  it('throws when subscription is missing', async () => {
    await expect(getBackInStockSubscription('missing')).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });
});

describe('deleteBackInStockSubscription', () => {
  it('deletes existing subscription', async () => {
    const subscription = await insertSubscription((await insertVariant()).id);

    await expect(
      deleteBackInStockSubscription(subscription.id)
    ).resolves.toEqual({ deleted: true });
    expect(await db.$count(BackInStockSubscription)).toBe(0);
  });
});

describe('notifyBackInStockSubscribers', () => {
  it('sends emails and marks notified', async () => {
    const variant = await insertVariant({ sku: 'SKU-1' });
    const subscription = await insertSubscription(variant.id);
    sendBackInStockEmail.mockResolvedValue({ success: true });

    const result = await notifyBackInStockSubscribers(variant.id);

    expect(result.notified).toBe(1);
    expectCalledWith(sendBackInStockEmail, {
      to: 'buyer@example.com',
      variant: match.objectContaining({ id: variant.id }),
    });
    const stored = await db.query.backInStockSubscription.findFirst({
      where: { id: subscription.id },
    });
    expect(stored?.notifiedAt).toBeInstanceOf(Date);
    expect(await notifyBackInStockSubscribers(variant.id)).toEqual({
      notified: 0,
    });
  });
});

describe('SUBSCRIPTION_STATUSES', () => {
  it('includes pending, notified, and all', () => {
    expect(SUBSCRIPTION_STATUSES).toEqual(['pending', 'notified', 'all']);
  });
});

describe('back-in-stock edge cases', () => {
  beforeEach(() => {
    sendBackInStockEmail.mockReset();
  });

  it('keeps the customer filter and builds where clauses per status', () => {
    expect(parseSubscriptionListParams({ customerId: ' c1 ' })).toMatchObject({
      customerId: 'c1',
      status: 'pending',
    });
    expect(
      buildSubscriptionWhere({ variantId: 'v1', customerId: 'c1' })
    ).toEqual({
      variantId: 'v1',
      customerId: 'c1',
      notifiedAt: { isNull: true },
    });
    expect(buildSubscriptionWhere({ status: 'all', q: ' ' })).toEqual({});
    expect(buildSubscriptionWhere()).toEqual({ notifiedAt: { isNull: true } });
  });

  it('parses a subscribe form without an email or variant', () => {
    expect(() => parseSubscribeFromForm(new FormData())).toThrow(
      matching({ code: 'VARIANT_ID_REQUIRED' })
    );
    const form = new FormData();
    form.set('variantId', 'v1');
    expect(() => parseSubscribeFromForm(form)).toThrow(
      matching({ code: 'EMAIL_REQUIRED' })
    );
  });

  it('parseDeleteSubscriptionFromForm checks the intent and id', () => {
    const form = new FormData();
    expect(() => parseDeleteSubscriptionFromForm(form)).toThrow(
      matching({ code: 'INVALID_SUBSCRIPTION_ACTION' })
    );
    form.set('intent', 'delete');
    expect(() => parseDeleteSubscriptionFromForm(form)).toThrow(
      matching({ code: 'SUBSCRIPTION_ID_REQUIRED' })
    );
  });

  it('serializes a bare record with fallbacks', () => {
    expect(
      serializeBackInStockSubscription({
        id: 's1',
        variantId: 'v1',
        email: 'a@example.com',
        createdAt: '2026-01-01',
        variant: { productId: 'product-123456' },
        customer: { id: 'c1' },
      })
    ).toEqual({
      id: 's1',
      variantId: 'v1',
      customerId: null,
      email: 'a@example.com',
      notifiedAt: null,
      createdAt: '2026-01-01',
      variantSku: null,
      productId: 'product-123456',
      productTitle: 'product-',
      customer: { id: 'c1', name: null, email: null },
    });
    expect(
      serializeBackInStockSubscription({ id: 's2', productTitle: 'Stored' })
    ).toMatchObject({ productTitle: 'Stored', productId: null });
    expect(serializeBackInStockSubscription({ id: 's3' }).productTitle).toBe(
      null
    );
  });

  it('lists with raw params and titles untitled products by id', async () => {
    const variant = await insertVariant();
    await insertSubscription(variant.id);

    const result = await listBackInStockSubscriptions();

    expect(result.subscriptions[0].productTitle).toBe(
      variant.productId.slice(0, 8)
    );
  });

  it('loadBackInStockAdminIndexData defaults to pending with the page size', async () => {
    const variant = await insertVariant();
    for (let i = 0; i < 6; i += 1) {
      await insertSubscription(variant.id, { email: `a${i}@example.com` });
    }
    await insertSubscription(variant.id, {
      email: 'done@example.com',
      notifiedAt: new Date(),
    });

    const pending = await loadBackInStockAdminIndexData({
      request: new Request('http://shop.test/admin/back-in-stock?q=a'),
      pageSize: 5,
    });
    const all = await loadBackInStockAdminIndexData({
      request: new Request('http://shop.test/admin/back-in-stock?status=all'),
    });

    expect(pending.subscriptions).toHaveLength(5);
    expect(pending.total).toBe(6);
    expect(all.total).toBe(7);
  });

  it('notifies nobody without subscriptions or variant, and logs failed emails', async () => {
    expect(await notifyBackInStockSubscribers('v1')).toEqual({ notified: 0 });

    const variant = await insertVariant();
    await insertSubscription(variant.id, { email: 'a@example.com' });
    await insertSubscription(variant.id, { email: 'b@example.com' });
    sendBackInStockEmail
      .mockRejectedValueOnce(new Error('smtp down'))
      .mockResolvedValueOnce(undefined);
    expect(await notifyBackInStockSubscribers(variant.id)).toEqual({
      notified: 1,
    });
  });

  it('registerBackInStockSubscribers notifies on inventory.restocked', async () => {
    const on = fn();
    registerBackInStockSubscribers({ on });
    const variant = await insertVariant();
    await insertSubscription(variant.id);
    sendBackInStockEmail.mockResolvedValue(undefined);

    const [event, handler] = on.mock.calls[0].arguments;
    await handler({ variantId: variant.id });

    expect(event).toBe('inventory.restocked');
    expect(sendBackInStockEmail).toHaveBeenCalledTimes(1);
  });
});
