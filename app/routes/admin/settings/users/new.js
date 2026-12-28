// /admin/settings/users/new: invite a staff member (needs the settings
// permission); the page comes back with the invitation sent.

import { createController } from 'remix/router';

import { adminAuthContext } from '#/libs/auth/admin/index.server.js';
import { handleError } from '#/libs/error/index.server.js';
import {
  createAdminStaffUser,
  requirePermission,
  SETTINGS_MANAGE_PERMISSION,
} from '#/core/rbac/index.server.js';

import { routes } from '#/routes.js';
import { renderAdminPage } from '#/ui/admin/page.server.jsx';
import { AdminInviteUserPage } from '#/ui/admin/settings-page.jsx';

/**
 * @param {import('remix/router').RequestContext} context
 * @param {{
 *   actionData?: { ok?: boolean, error?: string },
 *   status?: number,
 * }} [submission]
 */
function render(context, { actionData, status } = {}) {
  return renderAdminPage(
    context,
    AdminInviteUserPage,
    { actionData },
    { heading: (t) => t('admin.settings.usersNew.title'), status }
  );
}

/** @param {import('remix/router').RequestContext} context */
async function action(context) {
  try {
    await requirePermission(
      context.get(adminAuthContext),
      SETTINGS_MANAGE_PERMISSION
    );
    const formData = await context.request.formData();
    await createAdminStaffUser({
      email: formData.get('email'),
      name: formData.get('name'),
    });
  } catch (err) {
    // Known errors (`code`) explain themselves; others are logged.
    const error =
      err?.code === 'FORBIDDEN'
        ? 'Forbidden'
        : err?.code
          ? err.message
          : handleError(err, {
              message: 'Admin staff invite failed',
              source: 'admin/settings/users/new',
            }).data.error;
    return render(context, { actionData: { error }, status: 400 });
  }
  return render(context, { actionData: { ok: true } });
}

export default createController(routes.admin.settings.users.new, {
  actions: {
    index: (context) => render(context),
    action,
  },
});
