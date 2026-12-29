// app/core/reviews/index.test.server.js

import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import {
  OrderLine,
  Review,
  Translation,
} from '#/libs/db/schema/index.server.js';

import { db, resetDatabase } from '#/test/helpers/db.js';
import { clearAllMocks, fn, mockModule } from '#/test/helpers/mock.js';
import {
  insertCustomer,
  insertOrder,
  insertProduct,
  insertRow,
  insertVariant,
} from '#/test/helpers/rows.js';

await mockModule('#/utils/logger.server.js', {
  default: { info: fn(), error: fn() },
});

const {
  attachReviewSummaries,
  buildReviewWhere,
  countPendingReviews,
  createReview,
  deleteReview,
  formatReviewSummary,
  getReview,
  getReviewSummary,
  hasVerifiedPurchase,
  listReviews,
  moderateReview,
  parseCreateReviewInput,
  parseModerateReviewInput,
  parseReviewListParams,
  parseReviewModerationFromForm,
  resolveReviewErrorStatus,
  REVIEW_STATUSES,
  serializeReview,
} = await import('#/core/reviews/index.server.js');

beforeEach(async () => {
  await resetDatabase();
  clearAllMocks();
});

/**
 * A review of a product by a customer.
 *
 * @param {Partial<typeof Review.$inferInsert>} [values]
 */
async function insertReview(values = {}) {
  const productId = values.productId ?? (await insertProduct()).id;
  const customerId = values.customerId ?? (await insertCustomer()).id;
  return insertRow(Review, {
    rating: 5,
    body: 'Great',
    ...values,
    productId,
    customerId,
  });
}

/**
 * An order with a line for a variant of the product.
 *
 * @param {string} customerId
 * @param {string} productId
 * @param {string} status
 */
async function insertPurchase(customerId, productId, status) {
  const variant = await insertVariant({ productId });
  const order = await insertOrder({ customerId, status });
  await insertRow(OrderLine, {
    orderId: order.id,
    variantId: variant.id,
    title: 'Item',
    quantity: 1,
    priceCents: 100,
    totalCents: 100,
  });
}

describe('parseReviewListParams', () => {
  it('parses pagination and filters', () => {
    const params = parseReviewListParams(
      new URLSearchParams('page=2&limit=10&status=approved&productId=prod_1')
    );
    expect(params).toEqual({
      page: 2,
      limit: 10,
      status: 'approved',
      productId: 'prod_1',
    });
  });

  it('rejects invalid status filters', () => {
    expect(() => parseReviewListParams({ status: 'bogus' })).toThrow(
      'Invalid review status filter'
    );
  });
});

describe('buildReviewWhere', () => {
  it('omits status when all is selected', () => {
    expect(buildReviewWhere({ status: 'all', productId: 'prod_1' })).toEqual({
      productId: 'prod_1',
    });
  });
});

describe('formatReviewSummary', () => {
  it('rounds average rating to one decimal', () => {
    expect(formatReviewSummary(4.56, 3)).toEqual({
      averageRating: 4.6,
      count: 3,
    });
  });
});

describe('parseCreateReviewInput', () => {
  it('validates rating and body', () => {
    expect(() =>
      parseCreateReviewInput({
        productId: 'prod_1',
        customerId: 'cust_1',
        rating: 6,
        body: 'Nice',
      })
    ).toThrow('Rating must be between 1 and 5');
  });
});

describe('resolveReviewErrorStatus', () => {
  it('maps customer and list validation errors to 400', () => {
    expect(
      resolveReviewErrorStatus(
        Object.assign(new Error('missing customer'), {
          code: 'CUSTOMER_ID_REQUIRED',
        })
      )
    ).toBe(400);
    expect(
      resolveReviewErrorStatus(
        Object.assign(new Error('bad status'), {
          code: 'INVALID_REVIEW_STATUS',
        })
      )
    ).toBe(400);
  });

  it('defaults other review errors to 422', () => {
    expect(
      resolveReviewErrorStatus(
        Object.assign(new Error('duplicate'), { code: 'DUPLICATE_REVIEW' })
      )
    ).toBe(422);
  });
});

describe('parseModerateReviewInput', () => {
  it('accepts approved status', () => {
    expect(parseModerateReviewInput({ status: 'approved' })).toEqual({
      status: 'approved',
    });
  });

  it('rejects invalid status', () => {
    expect(() => parseModerateReviewInput({ status: 'bogus' })).toThrow(
      'Invalid review status'
    );
  });
});

describe('parseReviewModerationFromForm', () => {
  it('maps approve intent to approved status', () => {
    const formData = new FormData();
    formData.set('id', 'rev_1');
    formData.set('intent', 'approve');
    expect(parseReviewModerationFromForm(formData)).toEqual({
      id: 'rev_1',
      status: 'approved',
    });
  });
});

describe('serializeReview', () => {
  it('includes product title and customer name', () => {
    const serialized = serializeReview(
      {
        id: 'rev_1',
        productId: 'prod_1',
        customerId: 'cust_1',
        rating: 5,
        title: null,
        body: 'Great',
        status: 'approved',
        verifiedPurchase: true,
        createdAt: new Date('2026-01-01T00:00:00.000Z'),
        updatedAt: new Date('2026-01-01T00:00:00.000Z'),
        customer: { id: 'cust_1', name: 'Ada', email: 'ada@example.com' },
      },
      { productTitle: 'Blue Tee' }
    );

    expect(serialized.productTitle).toBe('Blue Tee');
    expect(serialized.customerName).toBe('Ada');
  });
});

describe('hasVerifiedPurchase', () => {
  for (const status of ['confirmed', 'paid', 'fulfilled']) {
    it(`returns true when a ${status} order contains the product`, async () => {
      const customer = await insertCustomer();
      const product = await insertProduct();
      await insertPurchase(customer.id, product.id, status);

      expect(await hasVerifiedPurchase(customer.id, product.id)).toBe(true);
    });
  }

  it('returns false when no qualifying order', async () => {
    const customer = await insertCustomer();
    const product = await insertProduct();
    await insertPurchase(customer.id, product.id, 'cancelled');
    await insertPurchase(customer.id, (await insertProduct()).id, 'paid');

    expect(await hasVerifiedPurchase(customer.id, product.id)).toBe(false);
  });
});

describe('review summaries', () => {
  it('returns average and count from approved reviews', async () => {
    const product = await insertProduct();
    await insertReview({
      productId: product.id,
      rating: 5,
      status: 'approved',
    });
    await insertReview({
      productId: product.id,
      rating: 4,
      status: 'approved',
    });
    await insertReview({ productId: product.id, rating: 1 });

    expect(await getReviewSummary(product.id)).toEqual({
      averageRating: 4.5,
      count: 2,
    });
    expect(await getReviewSummary('none')).toEqual({
      averageRating: 0,
      count: 0,
    });
  });

  it('attaches summaries to products', async () => {
    const [rated, unrated] = [await insertProduct(), await insertProduct()];
    await insertReview({ productId: rated.id, rating: 3, status: 'approved' });

    const products = await attachReviewSummaries([
      { id: rated.id },
      { id: unrated.id },
    ]);

    expect(products.map((product) => product.reviewSummary)).toEqual([
      { averageRating: 3, count: 1 },
      { averageRating: 0, count: 0 },
    ]);
  });
});

describe('listReviews', () => {
  it('returns paginated serialized reviews with product titles', async () => {
    const customer = await insertCustomer({ name: 'Ada' });
    const review = await insertReview({ customerId: customer.id });
    await insertReview({ status: 'approved' });
    await insertRow(Translation, {
      entityType: 'product',
      entityId: review.productId,
      locale: 'en',
      field: 'title',
      value: 'Blue Tee',
    });

    const result = await listReviews({ status: 'pending', page: 1, limit: 20 });

    expect(result.total).toBe(1);
    expect(result.reviews[0]).toMatchObject({
      id: review.id,
      productTitle: 'Blue Tee',
      customerName: 'Ada',
    });
    expect(REVIEW_STATUSES).toContain('pending');
    expect(await countPendingReviews()).toBe(1);
  });

  it('lists public reviews without customer emails', async () => {
    const review = await insertReview({ status: 'approved' });

    const result = await listReviews({
      productId: review.productId,
      status: 'approved',
      page: 1,
      limit: 10,
      public: true,
    });

    expect(result.reviews).toHaveLength(1);
    expect(JSON.stringify(result.reviews)).not.toContain('@example.com');
  });
});

describe('createReview', () => {
  it('rejects duplicate reviews', async () => {
    const existing = await insertReview();

    await expect(
      createReview({
        productId: existing.productId,
        customerId: existing.customerId,
        rating: 5,
        body: 'Great',
      })
    ).rejects.toThrow('already reviewed');
  });

  it('creates pending review with verified flag', async () => {
    const customer = await insertCustomer();
    const product = await insertProduct();
    await insertPurchase(customer.id, product.id, 'fulfilled');

    const review = await createReview({
      productId: product.id,
      customerId: customer.id,
      rating: 5,
      body: 'Love it',
    });

    expect(review).toMatchObject({
      status: 'pending',
      verifiedPurchase: true,
      rating: 5,
    });
    expect(await db.$count(Review)).toBe(1);
  });
});

describe('getReview / moderateReview / deleteReview', () => {
  it('throw when the review is missing', async () => {
    for (const run of [
      () => getReview('missing'),
      () => moderateReview('missing', { status: 'approved' }),
      () => deleteReview('missing'),
    ]) {
      await expect(run()).rejects.toMatchObject({ code: 'NOT_FOUND' });
    }
  });

  it('moderates and deletes a review', async () => {
    const review = await insertReview();

    const updated = await moderateReview(review.id, { status: 'approved' });
    expect(updated.status).toBe('approved');
    expect((await getReview(review.id)).status).toBe('approved');

    await deleteReview(review.id);
    expect(await db.$count(Review)).toBe(0);
  });
});
