// app/ui/app-context.jsx
// The per-request values every Remix page renders with: translations, locale,
// currency, color mode and the CSP nonce. The successor of React's I18nContext, useT,
// useLocale, useFormatPrice and useColorMode.
//
// Server components read them with the get* readers below. Islands
// (`clientEntry`) cannot: each hydrates as its own root, without the server
// tree's context. Pass them translated labels and formatted prices as props.

import { formatPrice } from '#/core/currency/format.js';
import { DEFAULT_LOCALE } from '#/core/i18n/locales.js';
import { translate } from '#/core/i18n/translate.js';
import { DEFAULT_CURRENCY } from '#/core/settings/defaults.js';

/**
 * @typedef {object} AppContextValue
 * @property {string} locale BCP 47 tag of the page language
 * @property {string} currency ISO 4217 code amounts are shown in
 * @property {'light' | 'dark' | null} colorMode from the `theme` cookie; null
 *   when the visitor has not chosen (the inline script in `Document` then
 *   follows `prefers-color-scheme`)
 * @property {(key: string, params?: Record<string, string | number>) => string} t
 * @property {(cents: number, currency?: string) => string} formatPrice
 *   `formatPrice` from `#/core/currency/format` in `locale`, defaulting to
 *   `currency`
 * @property {string} [nonce] the request's Content Security Policy nonce
 *   (`getCspNonce`), for inline `<script>` and `<style>` elements
 */

/**
 * Builds the context value for one request.
 *
 * @param {object} [options]
 * @param {string} [options.locale]
 * @param {Record<string, any>} [options.messages] the catalog `t` reads
 *   (`loadMessages` / `loadStorefrontMessages` in `#/core/i18n/index.server`)
 * @param {string} [options.currency]
 * @param {'light' | 'dark' | null} [options.colorMode]
 * @returns {AppContextValue}
 */
export function createAppContextValue({
  locale = DEFAULT_LOCALE,
  messages = {},
  currency = DEFAULT_CURRENCY,
  colorMode = null,
} = {}) {
  return {
    locale,
    currency,
    colorMode,
    t: (key, params) => translate(key, params, messages),
    formatPrice: (cents, code = currency) => formatPrice(cents, code, locale),
  };
}

const FALLBACK = createAppContextValue();

/**
 * Provides `value` to every component below it.
 *
 * @param {import('remix/component').Handle<{
 *   value: AppContextValue,
 *   children?: import('remix/component').RemixNode,
 * }, AppContextValue>} handle
 */
export function AppContext(handle) {
  return () => {
    handle.context.set(handle.props.value);
    return handle.props.children;
  };
}

/**
 * The nearest `AppContext` value, or English/USD defaults outside one. Call it
 * in render, not setup, so a re-render sees the current value.
 *
 * @param {import('remix/component').Handle<any>} handle
 * @returns {AppContextValue}
 */
export function getAppContext(handle) {
  return handle.context.get(AppContext) ?? FALLBACK;
}

/**
 * The translate function (React: `useT()`).
 *
 * @param {import('remix/component').Handle<any>} handle
 */
export function getT(handle) {
  return getAppContext(handle).t;
}

/**
 * The page locale (React: `useLocale()`).
 *
 * @param {import('remix/component').Handle<any>} handle
 */
export function getLocale(handle) {
  return getAppContext(handle).locale;
}

/**
 * `formatPrice` bound to the page locale and currency (React:
 * `useFormatPrice()`).
 *
 * @param {import('remix/component').Handle<any>} handle
 */
export function getFormatPrice(handle) {
  return getAppContext(handle).formatPrice;
}

/**
 * The request's Content Security Policy nonce: set it as the `nonce` of every
 * inline `<script>` and `<style>` element and every `<script src>` a page
 * renders, or the policy blocks them. Undefined outside a page render.
 *
 * @param {import('remix/component').Handle<any>} handle
 * @returns {string | undefined}
 */
export function getNonce(handle) {
  return getAppContext(handle).nonce;
}

/**
 * The color mode the server knows from the `theme` cookie (React:
 * `useColorMode().theme`).
 *
 * @param {import('remix/component').Handle<any>} handle
 */
export function getColorMode(handle) {
  return getAppContext(handle).colorMode;
}
