// Storefront customer sign-in, sign-up, password reset and sign-out pages.

import { redirect } from 'remix/response/redirect';

import {
  getCustomerSession,
  customerAuth,
} from '#/libs/auth/customer/index.server';
import { loadStorefrontPageContext } from '#/core/storefront/page-context.server';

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
 * Signs the customer out and redirects home.
 *
 * @param {{ request: Request }} args
 */
export async function signOutCustomer({ request }) {
  await customerAuth.api.signOut({ headers: request.headers });
  return redirect('/');
}
