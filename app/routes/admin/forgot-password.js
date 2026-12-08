// /admin/forgot-password: asks for the admin's email and sends the reset
// link.

import { createController } from 'remix/router';

import config from '#/libs/config/index.js';
import logger from '#/utils/logger.server.js';
import { adminAuth } from '#/libs/auth/admin/index.server.js';
import { rateLimitMiddleware } from '#/libs/rate-limit.server.js';

import { routes } from '#/routes.js';
import { AdminForgotPasswordPage } from '#/ui/admin/auth-pages.jsx';
import { renderAdminAuthPage } from '#/ui/admin/page.server.jsx';

const META = {
  title: 'Admin — Forgot Password',
  description: 'Reset your admin password',
};

/**
 * @param {import('remix/router').RequestContext} context
 * @param {{ actionData?: object, status?: number }} [submission]
 */
function render(context, { actionData, status } = {}) {
  return renderAdminAuthPage(
    context,
    AdminForgotPasswordPage,
    { actionData },
    { ...META, status }
  );
}

/**
 * Sends the reset email. Answers success whether or not the account exists,
 * so the form does not reveal admin emails.
 *
 * @param {import('remix/router').RequestContext} context
 */
async function action(context) {
  const formData = await context.request.formData();
  const email = formData.get('email')?.toString() ?? '';
  if (!email) {
    return render(context, {
      actionData: { error: 'Email is required', email },
      status: 400,
    });
  }

  try {
    await adminAuth.api.requestPasswordReset({
      body: { email, redirectTo: `${config.baseUrl}/admin/reset-password` },
    });
  } catch (error) {
    logger.warn({ err: error }, 'Admin password reset request failed');
  }
  return render(context, { actionData: { success: true } });
}

export default createController(routes.admin.forgotPassword, {
  actions: {
    index: (context) => render(context),
    action: { middleware: [rateLimitMiddleware('auth')], handler: action },
  },
});
