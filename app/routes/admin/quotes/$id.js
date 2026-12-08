// /admin/quotes/:id: a quote with its lines, and marking a draft as sent
// (`intent` = `send-quote`).

import { redirect } from 'remix/response/redirect';
import { createController } from 'remix/router';

import { adminFormErrorMessage } from '#/libs/api/admin-ui/index.server.js';
import { getQuote, sendQuote } from '#/core/b2b/index.server.js';

import { routes } from '#/routes.js';
import { renderAdminPage } from '#/ui/admin/page.server.jsx';
import { AdminQuotePage } from '#/ui/admin/quotes-page.jsx';
import { renderStatusPage } from '#/ui/page.server.jsx';

/**
 * @param {import('remix/router').RequestContext} context
 * @param {{ actionData?: { error?: string }, status?: number }} [submission]
 */
async function render(context, { actionData, status } = {}) {
  let quote;
  try {
    quote = await getQuote(context.params.id);
  } catch (err) {
    if (err.code === 'NOT_FOUND' || err.status === 404) {
      return renderStatusPage(context, 404);
    }
    throw err;
  }
  return renderAdminPage(
    context,
    AdminQuotePage,
    { quote, actionData },
    { title: `${quote.quoteNumber} — Quotes`, status }
  );
}

/** @param {import('remix/router').RequestContext} context */
async function action(context) {
  const { id } = context.params;
  const formData = await context.request.formData();
  if (formData.get('intent') !== 'send-quote') {
    return render(context, {
      actionData: { error: 'Unknown action.' },
      status: 400,
    });
  }
  try {
    await sendQuote(id);
  } catch (err) {
    const error = adminFormErrorMessage(err, {
      message: 'Could not update quote.',
      source: 'admin/quotes/:id',
    });
    return render(context, { actionData: { error }, status: 400 });
  }
  return redirect(routes.admin.quotes.$id.show.href({ id }), 302);
}

export default createController(routes.admin.quotes.$id, {
  actions: {
    show: (context) => render(context),
    action,
  },
});
