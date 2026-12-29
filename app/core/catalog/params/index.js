/** The largest price a column holds: a 32-bit integer on Postgres. */
const MAX_PRICE_CENTS = 2_147_483_647;

/**
 * Parse a `page` query param: a whole number from 1, whatever the URL says.
 *
 * @param {string | null} value
 */
export function parsePageParam(value) {
  const page = parseInt(value ?? '', 10) || 1;
  return Math.min(Math.max(1, page), Number.MAX_SAFE_INTEGER);
}

/**
 * Parse a price filter query param in cents. Undefined when it is missing or
 * not a number; rounded and clamped to what a price column can compare with.
 *
 * @param {string | null} value
 * @returns {number | undefined}
 */
export function parsePriceParam(value) {
  const cents = value ? Number(value) : NaN;
  if (!Number.isFinite(cents)) return undefined;
  return Math.min(
    Math.max(Math.round(cents), -MAX_PRICE_CENTS),
    MAX_PRICE_CENTS
  );
}

/**
 * Parse shared GET query params for public catalog list endpoints. Invalid or
 * out-of-range `page` and `limit` values fall back to the defaults or clamp
 * (limit 1–100), as `parseListPagination` does for the other list endpoints.
 *
 * @param {URL} url
 */
export function parsePublicCatalogListParams(url) {
  const page = parsePageParam(url.searchParams.get('page'));
  const limit = Math.min(
    Math.max(1, parseInt(url.searchParams.get('limit'), 10) || 20),
    100
  );
  const locale = url.searchParams.get('locale') ?? 'en';
  const currency = url.searchParams.get('currency') ?? 'USD';
  const categoryId = url.searchParams.get('categoryId') ?? undefined;

  return { page, limit, locale, currency, categoryId };
}

/**
 * Parse locale + currency query params for public catalog detail endpoints.
 *
 * @param {URL} url
 */
export function parsePublicCatalogDetailParams(url) {
  const locale = url.searchParams.get('locale') ?? 'en';
  const currency = url.searchParams.get('currency') ?? 'USD';
  return { locale, currency };
}

/**
 * Parse locale query param for public category list endpoints.
 *
 * @param {URL} url
 */
export function parsePublicCategoryListParams(url) {
  return { locale: url.searchParams.get('locale') ?? 'en' };
}
