// app/core/i18n/index.js
// Client-safe i18n exports. No server-only imports.

import { useContext, useMemo } from 'react';

import { I18nContext } from '#/core/i18n/context.js';
import { DEFAULT_LOCALE } from '#/core/i18n/locales.js';
import { translate } from '#/core/i18n/translate.js';

export {
  ADMIN_AVAILABLE_LOCALES,
  DEFAULT_LOCALE,
  LOCALE_LABELS,
  LOCALE_OPTIONS,
  isValidLocaleTag,
  negotiateAcceptLanguage,
  normalizeLocaleList,
  parseCookieLocale,
  pickEnabledLocale,
} from '#/core/i18n/locales.js';
export { resolveMessageKey, translate } from '#/core/i18n/translate.js';

/**
 * React hook that returns the `t` translation function from the nearest
 * I18nContext provider.
 *
 * @returns {(key: string, params?: Record<string, string|number>) => string}
 */
export function useT() {
  const { t } = useContext(I18nContext);
  return t;
}

/**
 * React hook that returns the active locale from the nearest I18nContext
 * provider (falls back to `DEFAULT_LOCALE`).
 *
 * @returns {string}
 */
export function useLocale() {
  const { locale } = useContext(I18nContext);
  return locale ?? DEFAULT_LOCALE;
}

/**
 * Builds the `I18nContext` value for a layout that loaded `locale` + `messages`.
 * Memoized so consumers only re-render when the locale or catalog changes.
 *
 * @param {string} locale
 * @param {Record<string, any>} messages
 * @returns {{ locale: string, t: (key: string, params?: Record<string, string|number>) => string }}
 */
export function useI18nValue(locale, messages) {
  return useMemo(
    () => ({
      locale,
      t: (key, params) => translate(key, params, messages),
    }),
    [locale, messages]
  );
}
