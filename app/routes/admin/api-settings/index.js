// /admin/api-settings: the API keys and the outbound webhook subscriptions.
// Row actions (`intent` = `revoke-api-key` | `delete-webhook` |
// `toggle-webhook`, with `id`) are audited; the page comes back on the
// section of the row.

import { createController } from 'remix/router';

import { adminAuthContext } from '#/libs/auth/admin/index.server.js';
import { handleError } from '#/libs/error/index.server.js';
import { listApiKeys, revokeApiKey } from '#/core/api-keys/index.server.js';
import { recordAdminAudit } from '#/core/audit/index.server.js';
import {
  deleteSubscription,
  listSubscriptions,
  updateSubscription,
} from '#/core/webhooks/index.server.js';

import { routes } from '#/routes.js';
import { AdminApiSettingsPage } from '#/ui/admin/api-settings-page.jsx';
import { renderAdminPage } from '#/ui/admin/page.server.jsx';

/**
 * @param {import('remix/router').RequestContext} context
 * @param {{ intent?: string, status?: number }} [submission]
 */
async function render(context, { intent, status } = {}) {
  const [{ apiKeys }, { subscriptions }] = await Promise.all([
    listApiKeys({ page: 1, limit: 100 }),
    listSubscriptions(),
  ]);
  return renderAdminPage(
    context,
    AdminApiSettingsPage,
    {
      apiKeys,
      subscriptions,
      active:
        intent === 'delete-webhook' || intent === 'toggle-webhook'
          ? 'webhooks'
          : 'keys',
    },
    { title: 'API Settings — bermooda Admin', status }
  );
}

/**
 * Runs a row action.
 *
 * @param {import('remix/router').RequestContext} context
 * @param {string} intent
 * @param {FormData} formData
 * @returns {Promise<boolean>} false for an unknown intent or a missing id
 */
async function runIntent(context, intent, formData) {
  const user = context.get(adminAuthContext);
  const id = formData.get('id')?.toString();
  if (!id) return false;

  switch (intent) {
    case 'revoke-api-key':
      await revokeApiKey(id);
      await recordAdminAudit({
        user,
        action: 'api_key.revoked',
        entityType: 'api_key',
        entityId: id,
      });
      return true;
    case 'delete-webhook':
      await deleteSubscription(id);
      await recordAdminAudit({
        user,
        action: 'webhook.deleted',
        entityType: 'webhook_subscription',
        entityId: id,
      });
      return true;
    case 'toggle-webhook': {
      const active = formData.get('active') !== 'true';
      await updateSubscription(id, { active });
      await recordAdminAudit({
        user,
        action: 'webhook.updated',
        entityType: 'webhook_subscription',
        entityId: id,
        metadata: { active },
      });
      return true;
    }
    default:
      return false;
  }
}

/** @param {import('remix/router').RequestContext} context */
async function action(context) {
  const formData = await context.request.formData();
  const intent = formData.get('intent')?.toString() ?? '';
  let ok;
  try {
    ok = await runIntent(context, intent, formData);
  } catch (err) {
    // React showed no message for a failed row action; known errors
    // (`code`, e.g. a key that is gone) are not logged.
    if (!err?.code) {
      handleError(err, {
        message: 'Admin API settings action failed',
        source: 'admin/api-settings',
      });
    }
    ok = false;
  }
  return render(context, { intent, status: ok ? undefined : 400 });
}

export default createController(routes.admin.apiSettings, {
  actions: {
    index: (context) => render(context),
    action,
  },
});
