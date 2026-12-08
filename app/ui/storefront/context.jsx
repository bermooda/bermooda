// app/ui/storefront/context.jsx
// The storefront layout data every theme component can read: locale and
// currency choices, menus, layout slot blocks, the signed-in customer of the
// account area and the current URL. The successor of
// `useRouteLoaderData('routes/storefront/_layout')`.

import { DEFAULT_LOCALE } from '#/core/i18n/locales.js';
import { DEFAULT_CURRENCY } from '#/core/settings/defaults.js';

/**
 * @typedef {object} StorefrontMenuItem
 * @property {string} id
 * @property {string} label
 * @property {string | null} [url]
 * @property {boolean} [openInNew]
 */

/**
 * @typedef {object} StorefrontContextValue
 * @property {string} themeId the active theme
 * @property {string} locale
 * @property {string} currency
 * @property {{ id: string, handle: string, name: string, locale: string } | null} channel
 * @property {string[]} availableLocales
 * @property {string[]} availableCurrencies
 * @property {{ main: StorefrontMenuItem[], footer: StorefrontMenuItem[], subHeader: StorefrontMenuItem[] }} menus
 * @property {Record<string, { pluginId: string, component: Function }[]>} slotBlocks
 *   the `layout.header` and `layout.footer` slot blocks
 * @property {Record<string, unknown> | null} customer the signed-in customer
 *   (account area only)
 * @property {string} pathname the request path, e.g. for active links
 * @property {string} search the query string, with its `?` (or empty)
 */

/** @type {StorefrontContextValue} */
const FALLBACK = Object.freeze({
  themeId: '',
  locale: DEFAULT_LOCALE,
  currency: DEFAULT_CURRENCY,
  channel: null,
  availableLocales: [DEFAULT_LOCALE],
  availableCurrencies: [DEFAULT_CURRENCY],
  menus: { main: [], footer: [], subHeader: [] },
  slotBlocks: {},
  customer: null,
  pathname: '/',
  search: '',
});

/**
 * Provides the storefront layout data to every component below it.
 *
 * @param {import('remix/component').Handle<{
 *   value: StorefrontContextValue,
 *   children?: import('remix/component').RemixNode,
 * }, StorefrontContextValue>} handle
 */
export function StorefrontContext(handle) {
  return () => {
    handle.context.set(handle.props.value);
    return handle.props.children;
  };
}

/**
 * The storefront layout data, or defaults outside a storefront page. Call it
 * in render, not setup.
 *
 * @param {import('remix/component').Handle<any>} handle
 * @returns {StorefrontContextValue}
 */
export function getStorefront(handle) {
  return handle.context.get(StorefrontContext) ?? FALLBACK;
}
