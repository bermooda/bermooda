// Layout data for every storefront page and for the customer account area.

import { redirect } from 'remix/response/redirect';

import { readCookie, serializeCookie } from '#/utils/cookies/index.server.js';
import { getCustomerSession } from '#/libs/auth/customer/index.server.js';
import { buildLoginRedirectUrl } from '#/libs/auth/shared/index.server.js';
import { resolveChannelFromRequest } from '#/core/channels/index.server.js';
import { getMenuByHandle } from '#/core/content/index.server.js';
import { getRequestCurrency } from '#/core/currency/index.server.js';
import {
  loadStorefrontMessages,
  resolveLocale,
} from '#/core/i18n/index.server.js';
import {
  normalizeReferralCode,
  settleReferral,
} from '#/core/loyalty/index.server.js';
import {
  getEnabledCurrencies,
  getEnabledLocales,
} from '#/core/settings/index.server.js';
import { loadStorefrontPageContext } from '#/core/storefront/page-context.server.js';
import { getSlotBlocksMap } from '#/core/themes/index.server.js';

const REF_COOKIE = 'bermooda_ref';
const REF_MAX_AGE = 30 * 24 * 60 * 60; // 30 days

/**
 * Locale, currency, channel, messages, menus and layout slot blocks for every
 * storefront page. Resolves the locale (which may set its cookie) and tracks
 * `?ref=` referral codes, appending their cookies to `headers`.
 *
 * @param {{ request: Request, headers: Headers }} args
 */
export async function loadStorefrontLayout({ request, headers }) {
  const locale = await resolveLocale(request, headers);
  const channel = await resolveChannelFromRequest(request);
  const currency = await getRequestCurrency(request);

  const url = new URL(request.url);
  const refParam = url.searchParams.get('ref')?.trim();
  const refCode = refParam ? normalizeReferralCode(refParam) : null;
  const cookieRef = readCookie(request, REF_COOKIE);
  const effectiveRef = refCode ?? cookieRef;
  const session = await getCustomerSession(request);

  // Track once per signed-in customer, then drop the cookie so later page
  // views skip the loyalty lookup. Guests keep the cookie until they sign in.
  const referralSettled =
    effectiveRef && session?.user?.id
      ? await settleReferral(effectiveRef, session.user.id)
      : false;

  const [
    messages,
    availableCurrencies,
    availableLocales,
    mainMenu,
    footerMenu,
    subHeaderMenu,
    slotBlocks,
  ] = await Promise.all([
    loadStorefrontMessages(locale),
    getEnabledCurrencies(),
    getEnabledLocales(),
    getMenuByHandle('main', { locale }),
    getMenuByHandle('footer', { locale }),
    getMenuByHandle('sub-header', { locale }),
    getSlotBlocksMap(['layout.header', 'layout.footer']),
  ]);

  if (referralSettled) {
    if (cookieRef) {
      headers.append(
        'Set-Cookie',
        serializeCookie(REF_COOKIE, '', { maxAge: 0 })
      );
    }
  } else if (refCode) {
    headers.append(
      'Set-Cookie',
      serializeCookie(REF_COOKIE, refCode, {
        maxAge: REF_MAX_AGE,
        httpOnly: true,
      })
    );
  }

  return {
    locale,
    currency,
    channel: {
      id: channel.id,
      handle: channel.handle,
      name: channel.name,
      locale: channel.locale,
    },
    messages,
    availableLocales,
    availableCurrencies,
    menus: {
      main: mainMenu?.items ?? [],
      footer: footerMenu?.items ?? [],
      subHeader: subHeaderMenu?.items ?? [],
    },
    slotBlocks,
  };
}

/**
 * The signed-in customer for the account area, or a redirect to sign in.
 *
 * @param {{ request: Request }} args
 */
export async function loadAccountLayout({ request }) {
  const { themeId } = await loadStorefrontPageContext(request);
  const session = await getCustomerSession(request);

  if (!session?.user) {
    return redirect(buildLoginRedirectUrl('/account/login', request), 302);
  }

  return { themeId, customer: session.user };
}
