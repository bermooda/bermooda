// GET /api/admin/v1/reviews — list reviews
// Requires admin-scoped API key.

import { createController } from 'remix/router';

import { createDomainErrorMapper } from '#/libs/api/admin/index.server.js';
import {
  listReviews,
  parseReviewListParams,
  REVIEW_STATUSES,
} from '#/core/reviews/index.server.js';

import { routes } from '#/routes.js';

const mapReviewListError = createDomainErrorMapper({
  badRequest: ['INVALID_REVIEW_STATUS'],
});

async function index({ request }) {
  const url = new URL(request.url);

  try {
    const params = parseReviewListParams(url.searchParams);
    const result = await listReviews(params);
    return Response.json({
      ...result,
      reviewStatuses: REVIEW_STATUSES,
    });
  } catch (err) {
    return mapReviewListError(err);
  }
}

export default createController(routes.api.admin.v1.reviews, {
  actions: {
    index,
  },
});
