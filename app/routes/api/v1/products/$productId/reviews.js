import { createController } from 'remix/router';

import {
  jsonDomainError,
  parseJsonBody,
} from '#/libs/api/public/index.server.js';
import {
  createReview,
  listReviewsForProduct,
  parseReviewListParams,
  resolveReviewErrorStatus,
  serializePublicReview,
} from '#/core/reviews/index.server.js';
import { authorizeApiCustomer } from '#/core/storefront/api-customer.server.js';

import { routes } from '#/routes.js';

async function index({ request, params }) {
  const url = new URL(request.url);

  try {
    const query = parseReviewListParams(url.searchParams);
    const result = await listReviewsForProduct(params.productId, {
      page: query.page,
      limit: query.limit,
    });
    return Response.json(result);
  } catch (err) {
    return jsonDomainError(err, {
      defaultStatus: resolveReviewErrorStatus(err),
    });
  }
}

async function create({ request, params }) {
  const parsed = await parseJsonBody(request, {
    defaultValue: {},
    invalidMessage: 'Invalid JSON',
  });
  if (parsed.error) return parsed.error;

  try {
    const review = await createReview({
      productId: params.productId,
      customerId: await authorizeApiCustomer(request, parsed.body.customerId),
      rating: parsed.body.rating,
      title: parsed.body.title,
      body: parsed.body.body,
    });
    return Response.json(
      { review: serializePublicReview(review) },
      { status: 201 }
    );
  } catch (err) {
    return jsonDomainError(err, {
      defaultStatus: resolveReviewErrorStatus(err),
    });
  }
}

export default createController(routes.api.v1.products.$productId.reviews, {
  actions: {
    index,
    create,
  },
});
