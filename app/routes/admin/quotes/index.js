// /admin/quotes: B2B quotes, and marking a draft as sent
// (`intent` = `send-quote`, `quoteId`).

import { createController } from 'remix/router';

import {
  adminFormErrorMessage,
  parseAdminSearchParams,
} from '#/libs/api/admin-ui/index.server.js';
import { loadQuoteAdminIndexData, sendQuote } from '#/core/b2b/index.server.js';

import { routes } from '#/routes.js';
import { redirectToList } from '#/ui/admin/list.server.js';
import { renderAdminPage } from '#/ui/admin/page.server.jsx';
import { AdminQuotesPage } from '#/ui/admin/quotes-page.jsx';

const PAGE_SIZE = 20;

/**
 * @param {import('remix/router').RequestContext} context
 * @param {number} [status]
 */
async function render(context, status) {
  const { url } = context;
  const { page } = parseAdminSearchParams(url.searchParams, {
    limit: PAGE_SIZE,
  });
  const data = await loadQuoteAdminIndexData({ page, limit: PAGE_SIZE });

  return renderAdminPage(
    context,
    AdminQuotesPage,
    {
      quotes: data.quotes,
      total: data.total,
      page: data.page,
      totalPages: Math.ceil(data.total / PAGE_SIZE),
      search: url.search,
    },
    { status }
  );
}

/** @param {import('remix/router').RequestContext} context */
async function action(context) {
  const formData = await context.request.formData();
  const quoteId = formData.get('quoteId')?.toString();
  // The list shows no message (as React's did): a failure comes back as 400.
  if (formData.get('intent') !== 'send-quote' || !quoteId) {
    return render(context, 400);
  }
  try {
    await sendQuote(quoteId);
  } catch (err) {
    adminFormErrorMessage(err, {
      message: 'Could not update quote.',
      source: 'admin/quotes',
    });
    return render(context, 400);
  }
  return redirectToList(context);
}

export default createController(routes.admin.quotes, {
  actions: {
    index: (context) => render(context),
    action,
  },
});
