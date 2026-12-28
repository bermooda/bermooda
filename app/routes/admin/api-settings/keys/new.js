// /admin/api-settings/keys/new: create an API key (`label`, `scopes`); the
// page comes back with the key, shown only this once.

import { createController } from 'remix/router';

import { handleError } from '#/libs/error/index.server.js';
import {
  createApiKey,
  parseCreateApiKeyFormData,
} from '#/core/api-keys/index.server.js';

import { routes } from '#/routes.js';
import { AdminApiKeyNewPage } from '#/ui/admin/api-settings-page.jsx';
import { renderAdminPage } from '#/ui/admin/page.server.jsx';

/**
 * @param {import('remix/router').RequestContext} context
 * @param {{
 *   actionData?: { ok?: boolean, key?: string, error?: string },
 *   status?: number,
 * }} [submission]
 */
function render(context, { actionData, status } = {}) {
  return renderAdminPage(
    context,
    AdminApiKeyNewPage,
    { actionData },
    { heading: (t) => t('admin.apiSettings.keysNew.title'), status }
  );
}

/** @param {import('remix/router').RequestContext} context */
async function action(context) {
  const formData = await context.request.formData();
  try {
    const { key } = await createApiKey(parseCreateApiKeyFormData(formData));
    return render(context, { actionData: { ok: true, key } });
  } catch (err) {
    // Validation errors (`code`) explain themselves; others are logged.
    const error = err?.code
      ? err.message
      : handleError(err, {
          message: 'Admin API key create failed',
          source: 'admin/api-settings/keys/new',
        }).data.error;
    return render(context, { actionData: { error }, status: 400 });
  }
}

export default createController(routes.admin.apiSettings.keys.new, {
  actions: {
    index: (context) => render(context),
    action,
  },
});
