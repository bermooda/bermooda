// The storefront pages. `middleware` loads the layout data every page needs
// (locale, currency, menus, layout slot blocks; the successor of the React
// Router `_layout` loader) into the request context; `controllers` pairs each
// route map node with its handler module (app/router.js maps them).

import { getThemeFromRequest } from '#/utils/theme.server.js';
import { loadStorefrontLayout } from '#/core/storefront/layout.server.js';
import { preloadStorefrontTheme } from '#/core/themes/index.server.js';

import { routes } from '#/routes.js';
import accountAddresses from '#/routes/storefront/account/addresses.js';
import accountForgotPassword from '#/routes/storefront/account/forgot-password.js';
import account from '#/routes/storefront/account/index.js';
import accountLogin from '#/routes/storefront/account/login.js';
import accountLogout from '#/routes/storefront/account/logout.js';
import accountLoyalty from '#/routes/storefront/account/loyalty.js';
import accountOrders from '#/routes/storefront/account/orders.js';
import accountOrdersId from '#/routes/storefront/account/orders/$id.js';
import accountOrdersIdReturn from '#/routes/storefront/account/orders/$id/return.js';
import accountProfile from '#/routes/storefront/account/profile.js';
import accountRegister from '#/routes/storefront/account/register.js';
import accountResetPassword from '#/routes/storefront/account/reset-password.js';
import accountWishlist from '#/routes/storefront/account/wishlist.js';
import appsPluginId from '#/routes/storefront/apps/$pluginId.js';
import cart from '#/routes/storefront/cart/index.js';
import categoriesSlug from '#/routes/storefront/categories/$slug.js';
import checkout from '#/routes/storefront/checkout/index.js';
import collectionsHandle from '#/routes/storefront/collections/$handle.js';
import home from '#/routes/storefront/index.js';
import pagesSlug from '#/routes/storefront/pages/$slug.js';
import productsSlug from '#/routes/storefront/products/$slug.js';
import search from '#/routes/storefront/search.js';
import thankYouOrderNumber from '#/routes/storefront/thank-you/$orderNumber.js';
import { createAppContextValue } from '#/ui/app-context.jsx';
import { AppContextKey } from '#/ui/page.server.jsx';
import { StorefrontKey, withSetCookies } from '#/ui/storefront/page.server.jsx';

/**
 * Sets `AppContextKey` (translations, locale, currency, color mode) and
 * `StorefrontKey` (`getStorefront(handle)` in themes), then adds the cookies
 * the layout set (locale, referral) to the response.
 *
 * @type {import('remix/router').Middleware}
 */
export async function storefrontMiddleware(context, next) {
  const { request } = context;
  const headers = new Headers();
  const [{ messages, ...layout }, themeId] = await Promise.all([
    loadStorefrontLayout({ request, headers }),
    preloadStorefrontTheme(),
  ]);

  context.set(
    AppContextKey,
    createAppContextValue({
      locale: layout.locale,
      messages,
      currency: layout.currency,
      colorMode: getThemeFromRequest(request),
    })
  );
  context.set(StorefrontKey, {
    ...layout,
    themeId,
    customer: null,
    pathname: context.url.pathname,
    search: context.url.search,
  });

  return withSetCookies(await next(), headers);
}

/** @type {import('remix/router').Middleware[]} */
export const middleware = [storefrontMiddleware];

export const controllers = [
  [routes.storefront, home],
  [routes.storefront.products.$slug, productsSlug],
  [routes.storefront.categories.$slug, categoriesSlug],
  [routes.storefront.collections.$handle, collectionsHandle],
  [routes.storefront.search, search],
  [routes.storefront.cart, cart],
  [routes.storefront.checkout, checkout],
  [routes.storefront.thankYou.$orderNumber, thankYouOrderNumber],
  [routes.storefront.account, account],
  [routes.storefront.account.login, accountLogin],
  [routes.storefront.account.register, accountRegister],
  [routes.storefront.account.forgotPassword, accountForgotPassword],
  [routes.storefront.account.resetPassword, accountResetPassword],
  [routes.storefront.account.logout, accountLogout],
  [routes.storefront.account.orders, accountOrders],
  [routes.storefront.account.orders.$id, accountOrdersId],
  [routes.storefront.account.orders.$id.return, accountOrdersIdReturn],
  [routes.storefront.account.addresses, accountAddresses],
  [routes.storefront.account.profile, accountProfile],
  [routes.storefront.account.wishlist, accountWishlist],
  [routes.storefront.account.loyalty, accountLoyalty],
  [routes.storefront.apps.$pluginId, appsPluginId],
  [routes.storefront.pages.$slug, pagesSlug],
];
