// /admin/security: the signed-in admin turns email two-factor sign-in on or
// off (`intent` = `enable` | `disable`, confirmed with their password).

import { createController } from 'remix/router';

import { adminAuth, adminAuthContext } from '#/libs/auth/admin/index.server.js';
import { callAdminAuth } from '#/libs/auth/admin/pages.server.js';
import { handleError } from '#/libs/error/index.server.js';
import { rateLimitMiddleware } from '#/libs/rate-limit.server.js';
import { isAdminEmailReady } from '#/core/auth/email-ready.server.js';

import { routes } from '#/routes.js';
import { AdminShellKey, renderAdminPage } from '#/ui/admin/page.server.jsx';
import { AdminSecurityPage } from '#/ui/admin/security-page.jsx';
import { getRequestAppContext } from '#/ui/page.server.jsx';

/**
 * @param {import('remix/router').RequestContext} context
 * @param {{ actionData?: object, status?: number, headers?: Headers }} [submission]
 */
function render(context, { actionData, status, headers } = {}) {
  const user = context.get(adminAuthContext);
  return renderAdminPage(
    context,
    AdminSecurityPage,
    {
      twoFactorEnabled: Boolean(user.twoFactorEnabled),
      emailReady: isAdminEmailReady(),
      actionData,
    },
    { heading: (t) => t('admin.security.title'), status, headers }
  );
}

/**
 * Records the new two-factor state for the re-rendered page and its shell
 * (the banner).
 *
 * @param {import('remix/router').RequestContext} context
 * @param {boolean} enabled
 */
function setTwoFactorEnabled(context, enabled) {
  const user = { ...context.get(adminAuthContext), twoFactorEnabled: enabled };
  context.set(adminAuthContext, user);
  context.set(AdminShellKey, { ...context.get(AdminShellKey), user });
}

/** @param {import('remix/router').RequestContext} context */
async function action(context) {
  const { t } = getRequestAppContext(context);
  const formData = await context.request.formData();
  const intent = formData.get('intent') === 'disable' ? 'disable' : 'enable';
  const password = formData.get('password')?.toString() ?? '';
  const fail = (error) =>
    render(context, { actionData: { error }, status: 400 });

  if (!password.trim()) return fail(t('admin.security.passwordRequired'));
  if (intent === 'enable' && !isAdminEmailReady()) {
    return fail(t('admin.security.emailNotReady'));
  }

  try {
    const endpoint =
      intent === 'enable'
        ? adminAuth.api.enableTwoFactor
        : adminAuth.api.disableTwoFactor;
    const { response, body, error } = await callAdminAuth(
      endpoint,
      context.request,
      { password }
    );
    if (error) {
      return fail(
        response.status < 500 ? error : t(`admin.security.${intent}Failed`)
      );
    }

    // Better Auth refreshes the session cookie with the new state.
    const headers = new Headers();
    for (const cookie of response.headers.getSetCookie()) {
      headers.append('Set-Cookie', cookie);
    }
    setTwoFactorEnabled(context, intent === 'enable');
    const backupCodes =
      intent === 'enable' &&
      Array.isArray(body?.backupCodes) &&
      body.backupCodes.length > 0
        ? body.backupCodes
        : undefined;
    return render(context, {
      actionData: {
        success: t(`admin.security.${intent}Success`),
        backupCodes,
      },
      headers,
    });
  } catch (error) {
    const handled = handleError(error, {
      message: 'Admin two-factor change failed',
      source: 'admin/security',
      userMessage: t('admin.security.genericError'),
    });
    return fail(handled.data.error);
  }
}

export default createController(routes.admin.security, {
  actions: {
    index: (context) => render(context),
    action: { middleware: [rateLimitMiddleware('auth')], handler: action },
  },
});
