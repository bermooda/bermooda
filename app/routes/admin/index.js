// /admin: the admin entry. Signed-in admins go to the dashboard; before the
// first admin exists it is the onboarding form, afterwards the sign-in form.
// Both post here (`_intent` = `onboard` or `login`).

import { redirect } from 'remix/response/redirect';
import { createController } from 'remix/router';

import config from '#/libs/config/index.js';
import { adminAuth } from '#/libs/auth/admin/index.server.js';
import {
  callAdminAuth,
  redirectWithCookies,
} from '#/libs/auth/admin/pages.server.js';
import { handleError } from '#/libs/error/index.server.js';
import { rateLimitMiddleware } from '#/libs/rate-limit.server.js';
import {
  createFirstAdmin,
  mapOnboardingActionError,
  parseOnboardingFormData,
  resolveAdminEntryMode,
} from '#/core/admin-onboarding/index.server.js';

import { routes } from '#/routes.js';
import { AdminLoginPage, AdminOnboardingPage } from '#/ui/admin/auth-pages.jsx';
import { renderAdminAuthPage } from '#/ui/admin/page.server.jsx';

const DESCRIPTION = 'Admin panel entry';

/**
 * Where to go after signing in: `returnTo` when it is an admin URL, else the
 * dashboard.
 *
 * @param {URL} url
 */
function resolveReturnTo(url) {
  const returnTo = url.searchParams.get('returnTo') || '';
  return returnTo.startsWith('/admin')
    ? returnTo
    : config.auth.adminCallbackUrl;
}

/**
 * Renders the form of the current entry mode.
 *
 * @param {import('remix/router').RequestContext} context
 * @param {{ actionData?: Record<string, any>, status?: number }} [submission]
 */
async function renderEntry(context, { actionData, status } = {}) {
  const mode = await resolveAdminEntryMode();
  if (mode === 'onboarding') {
    return renderAdminAuthPage(
      context,
      AdminOnboardingPage,
      { actionData },
      { title: 'Admin — Setup', description: DESCRIPTION, status }
    );
  }
  return renderAdminAuthPage(
    context,
    AdminLoginPage,
    {
      onboarded: context.url.searchParams.get('onboarded') === '1',
      error: actionData?.error ?? context.url.searchParams.get('error'),
      email: actionData?.email,
    },
    { title: 'Admin — Sign in', description: DESCRIPTION, status }
  );
}

/** @param {import('remix/router').RequestContext} context */
async function index(context) {
  const session = await adminAuth.api.getSession({
    headers: context.request.headers,
  });
  if (session?.user) return redirect('/admin/dashboard', 302);
  return renderEntry(context);
}

/**
 * Signs the admin in. A 2FA account goes on to `/admin/verify-2fa` with the
 * two-factor cookie; everyone else to `returnTo` with the session cookie.
 *
 * @param {import('remix/router').RequestContext} context
 * @param {FormData} formData
 */
async function login(context, formData) {
  const email = String(formData.get('email') ?? '');
  const returnTo = resolveReturnTo(context.url);
  const { response, error, body } = await callAdminAuth(
    adminAuth.api.signInEmail,
    context.request,
    {
      email,
      password: String(formData.get('password') ?? ''),
      callbackURL: returnTo,
    }
  );
  if (error) {
    return renderEntry(context, {
      actionData: { error, email },
      status: response.status,
    });
  }
  return redirectWithCookies(
    body?.twoFactorRedirect ? '/admin/verify-2fa' : returnTo,
    response
  );
}

/**
 * Creates the first admin, then shows the sign-in form.
 *
 * @param {import('remix/router').RequestContext} context
 * @param {FormData} formData
 */
async function onboard(context, formData) {
  const { name, email, password, confirmPassword } =
    parseOnboardingFormData(formData);
  try {
    await createFirstAdmin({ name, email, password, confirmPassword });
    return redirect('/admin?onboarded=1', 302);
  } catch (error) {
    if (error instanceof Response) return error;

    const mapped = mapOnboardingActionError(error, { name, email });
    if (mapped) {
      return renderEntry(context, {
        actionData: mapped.body,
        status: mapped.status,
      });
    }

    // 400, not 500: a client navigation does not render a 5xx page.
    const handled = handleError(error, {
      message: 'Admin onboarding action error',
      source: 'admin/onboarding',
      userMessage: 'Something went wrong. Please try again.',
    });
    return renderEntry(context, {
      actionData: { error: handled.data.error },
      status: 400,
    });
  }
}

/** @param {import('remix/router').RequestContext} context */
async function action(context) {
  const formData = await context.request.formData();
  const { intent } = parseOnboardingFormData(formData);
  if (intent === 'login') return login(context, formData);
  if (intent === 'onboard') return onboard(context, formData);
  return renderEntry(context, {
    actionData: { error: 'Invalid request.' },
    status: 400,
  });
}

export default createController(routes.admin, {
  actions: {
    index,
    action: { middleware: [rateLimitMiddleware('auth')], handler: action },
  },
});
