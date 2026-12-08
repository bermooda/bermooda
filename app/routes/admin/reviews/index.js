// /admin/reviews: product reviews by status; approve, reject or delete.

import { createController } from 'remix/router';

import {
  countPendingReviews,
  deleteReview,
  listReviews,
  moderateReview,
  parseReviewListParams,
  parseReviewModerationFromForm,
} from '#/core/reviews/index.server.js';

import { routes } from '#/routes.js';
import { filterHref } from '#/ui/admin/filter-pills.jsx';
import { redirectToList } from '#/ui/admin/list.server.js';
import { renderAdminPage } from '#/ui/admin/page.server.jsx';
import { AdminReviewsPage } from '#/ui/admin/reviews-page.jsx';

const PAGE_SIZE = 20;
const TAB_KEYS = ['pending', 'approved', 'rejected', 'all'];

/**
 * @param {import('remix/router').RequestContext} context
 * @param {{ status?: number }} [options]
 */
async function render(context, { status: responseStatus } = {}) {
  const { url } = context;
  const status = url.searchParams.get('status') ?? 'pending';
  const params = parseReviewListParams({
    ...Object.fromEntries(url.searchParams.entries()),
    status,
    limit: String(PAGE_SIZE),
  });
  const [{ reviews, total, page }, pendingCount] = await Promise.all([
    listReviews(params),
    countPendingReviews(),
  ]);

  return renderAdminPage(
    context,
    AdminReviewsPage,
    {
      reviews,
      total,
      page,
      totalPages: Math.ceil(total / PAGE_SIZE),
      status,
      statusFilters: TAB_KEYS.map((key) => ({
        value: key,
        href: filterHref(url, 'status', key),
      })),
      pendingCount,
      search: url.search,
    },
    { status: responseStatus }
  );
}

export default createController(routes.admin.reviews, {
  actions: {
    index: (context) => render(context),
    async action(context) {
      const formData = await context.request.formData();
      try {
        const {
          id,
          status,
          delete: shouldDelete,
        } = parseReviewModerationFromForm(formData);
        if (shouldDelete) {
          await deleteReview(id);
        } else {
          await moderateReview(id, { status });
        }
      } catch {
        // The React page showed no error either; the list renders unchanged.
        return render(context, { status: 400 });
      }
      return redirectToList(context);
    },
  },
});
