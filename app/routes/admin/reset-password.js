// /admin/reset-password?token=…: sets a new admin password with the token
// from the reset email.

import { createController } from 'remix/router';

import { adminAuth } from '#/libs/auth/admin/index.server.js';
import { handleError } from '#/libs/error/index.server.js';
import { rateLimitMiddleware } from '#/libs/rate-limit.server.js';

import { routes } from '#/routes.js';
import { AdminResetPasswordPage } from '#/ui/admin/auth-pages.jsx';
import { renderAdminAuthPage } from '#/ui/admin/page.server.jsx';
import { getRequestAppContext } from '#/ui/page.server.jsx';

const META = {
  title: 'Admin — Reset Password',
  description: 'Set a new admin password',
};

const MIN_PASSWORD_LENGTH = 8;

/**
 * @param {import('remix/router').RequestContext} context
 * @param {{ actionData?: object, status?: number }} [submission]
 */
function render(context, { actionData, status } = {}) {
  const token = context.url.searchParams.get('token');
  return renderAdminAuthPage(
    context,
    AdminResetPasswordPage,
    {
      token,
      error: token ? null : 'Invalid or missing token',
      actionData,
    },
    { ...META, status }
  );
}

/**
 * Resets the password. A mismatch or a short password re-renders the form
 * with the message under the fields (the React page checked both in the
 * browser before submitting); a missing or expired token shows the failure.
 *
 * @param {import('remix/router').RequestContext} context
 */
async function action(context) {
  const formData = await context.request.formData();
  const token = formData.get('token')?.toString() ?? '';
  const password = formData.get('password')?.toString() ?? '';
  const confirmPassword = formData.get('confirmPassword')?.toString() ?? '';
  const { t } = getRequestAppContext(context);
  const fail = (actionData, status = 400) =>
    render(context, { actionData, status });

  if (!token || !password || !confirmPassword) {
    return fail({ error: 'All fields are required' });
  }
  if (password !== confirmPassword) {
    return fail({ passwordError: t('admin.auth.reset.passwordsDoNotMatch') });
  }
  if (password.length < MIN_PASSWORD_LENGTH) {
    return fail({ passwordError: t('admin.auth.reset.passwordTooShort') });
  }

  try {
    const result = await adminAuth.api.resetPassword({
      body: { token, newPassword: password },
    });
    if (!result?.status) return fail({ error: 'Invalid or expired token' });
    return render(context, { actionData: { success: true } });
  } catch (error) {
    if (error?.body?.code === 'PASSWORD_TOO_SHORT') {
      return fail({ error: 'Password must be at least 8 characters long' });
    }
    // An unknown or used token: the visitor's problem, not an outage.
    if (error?.body?.code === 'INVALID_TOKEN') {
      return fail({ error: 'Invalid or expired token' });
    }
    // 400, not 500: a client navigation does not render a 5xx page.
    const handled = handleError(error, {
      message: 'Admin password reset error',
      source: 'admin/reset-password',
      userMessage: 'Something went wrong. Please try again.',
    });
    return fail({ error: handled.data.error });
  }
}

export default createController(routes.admin.resetPassword, {
  actions: {
    index: (context) => render(context),
    action: { middleware: [rateLimitMiddleware('auth')], handler: action },
  },
});
