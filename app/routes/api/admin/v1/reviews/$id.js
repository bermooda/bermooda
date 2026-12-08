// GET /api/admin/v1/reviews/:id — get a single review
// PATCH /api/admin/v1/reviews/:id — moderate review status
// DELETE /api/admin/v1/reviews/:id — delete review
// Requires admin-scoped API key.

import { createController } from 'remix/router';

import {
  createDomainErrorMapper,
  parseJsonBody,
} from '#/libs/api/admin/index.server.js';
import {
  deleteReview,
  getReview,
  moderateReview,
  parseModerateReviewInput,
} from '#/core/reviews/index.server.js';

import { routes } from '#/routes.js';

const mapReviewError = createDomainErrorMapper({
  notFound: ['NOT_FOUND'],
  badRequest: ['INVALID_REVIEW_STATUS'],
});

async function show({ params }) {
  try {
    const review = await getReview(params.id);
    return Response.json({ review });
  } catch (err) {
    return mapReviewError(err);
  }
}

async function destroy({ params }) {
  try {
    await deleteReview(params.id);
    return Response.json({ deleted: true });
  } catch (err) {
    return mapReviewError(err);
  }
}

async function update({ request, params }) {
  const parsed = await parseJsonBody(request);
  if (parsed.error) return parsed.error;

  try {
    parseModerateReviewInput(parsed.body);
    const review = await moderateReview(params.id, parsed.body);
    return Response.json({ review });
  } catch (err) {
    return mapReviewError(err);
  }
}

export default createController(routes.api.admin.v1.reviews.$id, {
  actions: {
    show,
    update,
    destroy,
  },
});
