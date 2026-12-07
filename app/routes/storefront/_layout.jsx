/**
 * Storefront layout — pathless wrapper for all storefront routes.
 *
 * Provides:
 * - i18n context (locale + translated messages via I18nContext)
 * - locale + currency + available options passed to child routes
 * - navigation menus for theme chrome
 */
import { Outlet, useLoaderData } from 'react-router';

import { useI18nValue } from '#/core/i18n';
import { I18nContext } from '#/core/i18n/context';
import { loadStorefrontLayout } from '#/core/storefront/layout.server';
import { toReactRouterJson } from '#/core/storefront/react-router.server';

export async function loader({ request }) {
  return toReactRouterJson(loadStorefrontLayout, { request });
}

export default function StorefrontLayout() {
  const { locale, messages } = useLoaderData();
  const i18n = useI18nValue(locale, messages);

  return (
    <I18nContext.Provider value={i18n}>
      <Outlet />
    </I18nContext.Provider>
  );
}
