// app/core/i18n/index.js
// Client-safe i18n exports. No server-only imports.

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
