// /admin/discounts: discounts with search; toggle active and delete.

import { createController } from 'remix/router';

import {
  handleAdminActionError,
  parseAdminSearchParams,
} from '#/libs/api/admin-ui/index.server.js';
import {
  deleteDiscount,
  listDiscounts,
  toggleDiscountActive,
} from '#/core/discounts/index.server.js';

import { routes } from '#/routes.js';
import { AdminDiscountsPage } from '#/ui/admin/discounts-page.jsx';
import { redirectToList } from '#/ui/admin/list.server.js';
import { renderAdminPage } from '#/ui/admin/page.server.jsx';

const PAGE_SIZE = 20;

/**
 * @param {import('remix/router').RequestContext} context
 * @param {{ status?: number }} [options]
 */
async function render(context, { status } = {}) {
  const { url } = context;
  const { page, q } = parseAdminSearchParams(url.searchParams, {
    limit: PAGE_SIZE,
  });
  const { discounts, total } = await listDiscounts({
    page,
    limit: PAGE_SIZE,
    orderBy: { createdAt: 'desc' },
    q: q || undefined,
  });

  return renderAdminPage(
    context,
    AdminDiscountsPage,
    {
      discounts,
      total,
      page,
      totalPages: Math.ceil(total / PAGE_SIZE),
      q,
      search: url.search,
      now: Date.now(),
    },
    { status }
  );
}

/**
 * @param {FormData} formData
 * @returns {Promise<{ ok: boolean, error?: string }>}
 */
async function runIntent(formData) {
  const intent = formData.get('intent')?.toString();
  const id = formData.get('id')?.toString();

  if (intent === 'delete') {
    if (!id) return { ok: false, error: 'Missing id.' };
    try {
      await deleteDiscount(id);
    } catch (err) {
      return handleAdminActionError(err, {
        source: 'admin.discounts.delete',
        intent,
        userMessage: 'Could not delete discount.',
      });
    }
    return { ok: true };
  }

  if (intent === 'toggle-active') {
    if (!id) return { ok: false, error: 'Missing id.' };
    try {
      await toggleDiscountActive(id);
    } catch (err) {
      return handleAdminActionError(err, {
        source: 'admin.discounts.toggle-active',
        intent,
        knownCodes: { DISCOUNT_NOT_FOUND: { ok: false, error: 'Not found.' } },
        userMessage: 'Could not update discount status.',
      });
    }
    return { ok: true };
  }

  return { ok: false, error: 'Unknown intent.' };
}

export default createController(routes.admin.discounts, {
  actions: {
    index: (context) => render(context),
    async action(context) {
      const result = await runIntent(await context.request.formData());
      // The React list showed no error either; it renders unchanged.
      if (!result.ok) return render(context, { status: 400 });
      return redirectToList(context);
    },
  },
});
