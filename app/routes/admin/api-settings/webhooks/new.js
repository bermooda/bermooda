// /admin/api-settings/webhooks/new: add a webhook endpoint (`url`,
// `secret`, `label`, `events`), then back to the API settings.

import { redirect } from 'remix/response/redirect';
import { createController } from 'remix/router';

import { handleError } from '#/libs/error/index.server.js';
import { DOMAIN_EVENTS } from '#/core/events/names/index.js';
import { createSubscription } from '#/core/webhooks/index.server.js';

import { routes } from '#/routes.js';
import { AdminWebhookNewPage } from '#/ui/admin/api-settings-page.jsx';
import { renderAdminPage } from '#/ui/admin/page.server.jsx';

/**
 * @param {import('remix/router').RequestContext} context
 * @param {{ actionData?: { error?: string }, status?: number }} [submission]
 */
function render(context, { actionData, status } = {}) {
  return renderAdminPage(
    context,
    AdminWebhookNewPage,
    { supportedEvents: DOMAIN_EVENTS, actionData },
    { heading: (t) => t('admin.apiSettings.webhooksNew.title'), status }
  );
}

/** @param {import('remix/router').RequestContext} context */
async function action(context) {
  const formData = await context.request.formData();
  try {
    await createSubscription({
      url: formData.get('url')?.toString(),
      events: formData.getAll('events').map(String),
      secret: formData.get('secret')?.toString(),
      label: formData.get('label')?.toString(),
    });
  } catch (err) {
    // Validation errors (`code`) explain themselves; others are logged.
    const error = err?.code
      ? err.message
      : handleError(err, {
          message: 'Admin webhook create failed',
          source: 'admin/api-settings/webhooks/new',
        }).data.error;
    return render(context, { actionData: { error }, status: 400 });
  }
  return redirect(routes.admin.apiSettings.index.href(), 302);
}

export default createController(routes.admin.apiSettings.webhooks.new, {
  actions: {
    index: (context) => render(context),
    action,
  },
});
