// /admin/quotes/new: create a quote for a company with one line.

import { redirect } from 'remix/response/redirect';
import { createController } from 'remix/router';

import { adminFormErrorMessage } from '#/libs/api/admin-ui/index.server.js';
import {
  createQuote,
  listCompanies,
  listVariantsForQuoteForm,
  parseCreateQuoteForm,
} from '#/core/b2b/index.server.js';

import { routes } from '#/routes.js';
import { renderAdminPage } from '#/ui/admin/page.server.jsx';
import { AdminNewQuotePage } from '#/ui/admin/quotes-page.jsx';

/**
 * @param {import('remix/router').RequestContext} context
 * @param {{ actionData?: { error?: string }, status?: number }} [submission]
 */
async function render(context, { actionData, status } = {}) {
  const [{ companies }, variants] = await Promise.all([
    listCompanies({ limit: 100 }),
    listVariantsForQuoteForm(),
  ]);
  return renderAdminPage(
    context,
    AdminNewQuotePage,
    { companies, variants, actionData },
    { title: 'New quote — Quotes', status }
  );
}

/** @param {import('remix/router').RequestContext} context */
async function action(context) {
  const formData = await context.request.formData();
  try {
    const quote = await createQuote(parseCreateQuoteForm(formData));
    return redirect(routes.admin.quotes.$id.show.href({ id: quote.id }), 302);
  } catch (err) {
    const error = adminFormErrorMessage(err, {
      message: 'Could not create quote.',
      source: 'admin/quotes/new',
    });
    return render(context, { actionData: { error }, status: 400 });
  }
}

export default createController(routes.admin.quotes.new, {
  actions: {
    index: (context) => render(context),
    action,
  },
});
