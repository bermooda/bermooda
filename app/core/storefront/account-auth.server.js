// Storefront customer sign-in, sign-up, password reset and sign-out pages.

import { redirect } from 'remix/response/redirect';

import {
  getCustomerSession,
  customerAuth,
} from '#/libs/auth/customer/index.server.js';
import {
  loadStorefrontPageContext,
  parseReturnTo,
} from '#/core/storefront/page-context.server.js';

/**
 * Calls a Better Auth endpoint of the customer instance as a `Response`.
 *
 * @param {(args: { body: object, headers: Headers, asResponse: true }) => Promise<Response>} endpoint
 * @param {Request} request
 * @param {object} body
 * @returns {Promise<{ response: Response, error: string | null }>} `error`
 *   is the endpoint's message when it failed
 */
async function callAuth(endpoint, request, body) {
  const response = await endpoint({
    body,
    headers: request.headers,
    asResponse: true,
  });
  if (response.ok) return { response, error: null };
  const payload = await response.json().catch(() => null);
  return {
    response,
    error:
      typeof payload?.message === 'string' && payload.message
        ? payload.message
        : `Request failed (${response.status})`,
  };
}

/**
 * A redirect that carries the session cookies Better Auth set.
 *
 * @param {string} location
 * @param {Response} authResponse
 */
function redirectWithCookies(location, authResponse) {
  const response = redirect(location, 302);
  for (const cookie of authResponse.headers.getSetCookie()) {
    response.headers.append('Set-Cookie', cookie);
  }
  return response;
}

/**
 * @param {FormData} formData
 * @param {string} name
 */
function field(formData, name) {
  return formData.get(name)?.toString() ?? '';
}

/**
 * Sign-in page. Redirects signed-in customers to their account.
 *
 * @param {{ request: Request }} args
 */
export async function loadLoginPage({ request }) {
  const { themeId } = await loadStorefrontPageContext(request);
  const session = await getCustomerSession(request);
  if (session?.user) return redirect('/account');

  const url = new URL(request.url);
  const returnTo = url.searchParams.get('returnTo') ?? '/account';
  const error = url.searchParams.get('error') ?? null;

  return {
    themeId,
    returnTo,
    error,
  };
}

/**
 * Signs the customer in (`email`, `password`, `returnTo`) and redirects to
 * `returnTo` with the session cookie, or answers `{ error }` for the page.
 *
 * @param {{ request: Request }} args
 */
export async function loginPageAction({ request }) {
  const formData = await request.formData();
  const returnTo = parseReturnTo(formData, '/account');
  const { response, error } = await callAuth(
    customerAuth.api.signInEmail,
    request,
    {
      email: field(formData, 'email'),
      password: field(formData, 'password'),
      callbackURL: returnTo,
    }
  );
  if (error) return { error, email: field(formData, 'email') };
  return redirectWithCookies(returnTo, response);
}

/**
 * Sign-up page. Redirects signed-in customers to their account.
 *
 * @param {{ request: Request }} args
 */
export async function loadRegisterPage({ request }) {
  const { themeId } = await loadStorefrontPageContext(request);
  const session = await getCustomerSession(request);
  if (session?.user) return redirect('/account');

  const url = new URL(request.url);
  const error = url.searchParams.get('error') ?? null;

  return {
    themeId,
    error,
  };
}

/**
 * Creates a customer account (`name`, `email`, `password`). Answers
 * `{ success: true }` (the verification email is on its way) or `{ error }`.
 *
 * @param {{ request: Request }} args
 */
export async function registerPageAction({ request }) {
  const formData = await request.formData();
  const values = {
    name: field(formData, 'name'),
    email: field(formData, 'email'),
  };
  const { error } = await callAuth(customerAuth.api.signUpEmail, request, {
    ...values,
    password: field(formData, 'password'),
    callbackURL: '/account',
  });
  if (error) return { error, ...values };
  return { success: true };
}

/**
 * Forgot-password page.
 *
 * @param {{ request: Request }} args
 */
export async function loadForgotPasswordPage({ request }) {
  const { themeId } = await loadStorefrontPageContext(request);
  const url = new URL(request.url);
  const sent = url.searchParams.get('sent') === 'true';
  return {
    themeId,
    sent,
  };
}

/**
 * Sends the password reset email (`email`). Answers `{ sent: true }`, or
 * `{ error }`.
 *
 * @param {{ request: Request }} args
 */
export async function forgotPasswordPageAction({ request }) {
  const formData = await request.formData();
  const email = field(formData, 'email');
  const { error } = await callAuth(
    customerAuth.api.requestPasswordReset,
    request,
    {
      email,
      redirectTo: new URL('/account/reset-password', request.url).href,
    }
  );
  if (error) return { error, email };
  return { sent: true };
}

/**
 * Reset-password page for the token in the URL.
 *
 * @param {{ request: Request }} args
 */
export async function loadResetPasswordPage({ request }) {
  const { themeId } = await loadStorefrontPageContext(request);
  const url = new URL(request.url);
  const token = url.searchParams.get('token') ?? '';
  const error = url.searchParams.get('error') ?? null;
  return {
    themeId,
    token,
    error,
  };
}

/**
 * Sets a new password (`token`, `password`, `confirmPassword`) and redirects
 * to sign-in, or answers `{ error }`.
 *
 * @param {{ request: Request }} args
 */
export async function resetPasswordPageAction({ request }) {
  const formData = await request.formData();
  const password = field(formData, 'password');
  if (password !== field(formData, 'confirmPassword')) {
    return { error: 'Passwords do not match.' };
  }
  const { error } = await callAuth(customerAuth.api.resetPassword, request, {
    newPassword: password,
    token: field(formData, 'token'),
  });
  if (error) return { error };
  return redirect('/account/login?reset=true', 302);
}

/**
 * Signs the customer out and redirects home.
 *
 * @param {{ request: Request }} args
 */
export async function signOutCustomer({ request }) {
  const response = await customerAuth.api.signOut({
    headers: request.headers,
    asResponse: true,
  });
  return redirectWithCookies('/', response);
}
