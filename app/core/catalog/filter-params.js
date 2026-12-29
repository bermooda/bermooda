import {
  parsePageParam,
  parsePriceParam,
} from '#/core/catalog/params/index.js';

/** Default page size for storefront catalog listings (search, category, collection). */
export const STOREFRONT_CATALOG_PAGE_SIZE = 24;

/**
 * Parse catalog filter/sort/pagination params from a request URL.
 * Shared by search, category, and collection storefront routes.
 */
export function parseCatalogSearchParams(url) {
  const sort = url.searchParams.get('sort') ?? 'relevance';
  const page = parsePageParam(url.searchParams.get('page'));
  const inStock = url.searchParams.get('inStock') === '1' ? true : undefined;

  const priceMin = parsePriceParam(url.searchParams.get('priceMin'));
  const priceMax = parsePriceParam(url.searchParams.get('priceMax'));

  const attributes = {};
  for (const [key, value] of url.searchParams.entries()) {
    if (key.startsWith('attr_')) {
      const name = key.slice(5);
      attributes[name] = value.split(',').filter(Boolean);
    }
  }

  return {
    sort,
    page,
    filters: { priceMin, priceMax, inStock, attributes },
  };
}

/**
 * Parse storefront search page params (query + catalog filters).
 *
 * @param {URL} url
 */
export function parseStorefrontSearchParams(url) {
  const query = url.searchParams.get('q') ?? '';
  const categoryId = url.searchParams.get('category') || undefined;
  const { sort, page, filters } = parseCatalogSearchParams(url);

  return {
    query,
    sort,
    page,
    filters: { ...filters, categoryId },
  };
}
