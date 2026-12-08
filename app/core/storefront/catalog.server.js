// Storefront catalog pages: categories, collections and search.

import {
  parseCatalogSearchParams,
  parseStorefrontSearchParams,
} from '#/core/catalog/filter-params.js';
import {
  getCategoryBySlug,
  listCategories,
} from '#/core/catalog/index.server.js';
import { resolveChannelFromRequest } from '#/core/channels/index.server.js';
import { getCollectionByHandle } from '#/core/collections/index.server.js';
import { attachReviewSummaries } from '#/core/reviews/index.server.js';
import { search } from '#/core/search/index.server.js';
import {
  buildBreadcrumbJsonLd,
  buildCategoryMeta,
  buildCollectionMeta,
} from '#/core/seo/index.server.js';
import { loadStorefrontPageContext } from '#/core/storefront/page-context.server.js';
import { getSlotBlocksMap } from '#/core/themes/index.server.js';

/**
 * Category page with filtered, sorted products. A 404 response when the
 * category does not exist.
 *
 * @param {{ request: Request, params: Record<string, string | undefined> }} args
 */
export async function loadCategoryPage({ request, params }) {
  const { themeId, locale, currency } =
    await loadStorefrontPageContext(request);
  const channel = await resolveChannelFromRequest(request);
  const category = await getCategoryBySlug(params.slug, { locale });

  if (!category) {
    return new Response('Category not found', { status: 404 });
  }

  const url = new URL(request.url);
  const { sort, page, filters } = parseCatalogSearchParams(url);

  const {
    products: rawProducts,
    total,
    facets,
  } = await search({
    query: '',
    filters: {
      ...filters,
      categoryId: category.id,
      channelId: channel.id,
    },
    sort,
    page,
    limit: 24,
    locale,
    currency,
  });

  const [products, slotBlocks] = await Promise.all([
    attachReviewSummaries(rawProducts),
    getSlotBlocksMap(['category.top']),
  ]);
  const path = `/categories/${params.slug}`;
  const breadcrumb = buildBreadcrumbJsonLd(
    [
      { name: 'Home', url: '/' },
      { name: category.title, url: path },
    ],
    request
  );

  return {
    themeId,
    category,
    products,
    total,
    page,
    sort,
    filters: { ...filters, categoryId: category.id },
    facets,
    locale,
    currency,
    slotBlocks,
    path,
    jsonLd: breadcrumb,
    metaTags: await buildCategoryMeta({ category, request, path }),
  };
}

/**
 * Published collection page with filtered, sorted products. A 404 response
 * when the collection does not exist or is not published.
 *
 * @param {{ request: Request, params: Record<string, string | undefined> }} args
 */
export async function loadCollectionPage({ request, params }) {
  const { themeId, locale, currency } =
    await loadStorefrontPageContext(request);
  const channel = await resolveChannelFromRequest(request);
  const collection = await getCollectionByHandle(params.handle, {
    locale,
    publishedOnly: true,
  });

  if (!collection) {
    return new Response('Collection not found', { status: 404 });
  }

  const url = new URL(request.url);
  const { sort, page, filters } = parseCatalogSearchParams(url);

  const {
    products: rawProducts,
    total,
    facets,
  } = await search({
    query: '',
    filters: {
      ...filters,
      productIds: collection.productIds,
      channelId: channel.id,
    },
    sort,
    page,
    limit: 24,
    locale,
    currency,
  });

  const products = await attachReviewSummaries(rawProducts);
  const path = `/collections/${params.handle}`;
  const breadcrumb = buildBreadcrumbJsonLd(
    [
      { name: 'Home', url: '/' },
      { name: collection.title, url: path },
    ],
    request
  );

  return {
    themeId,
    collection: {
      id: collection.id,
      handle: collection.handle,
      title: collection.title,
      description: collection.description,
      collectionType: collection.collectionType,
    },
    products,
    total,
    page,
    sort,
    filters,
    facets,
    locale,
    currency,
    path,
    jsonLd: breadcrumb,
    metaTags: await buildCollectionMeta({ collection, request, path }),
  };
}

/**
 * Search results with facets and categories.
 *
 * @param {{ request: Request }} args
 */
export async function loadSearchPage({ request }) {
  const { themeId, locale, currency } =
    await loadStorefrontPageContext(request);
  const url = new URL(request.url);
  const { query, sort, page, filters } = parseStorefrontSearchParams(url);

  const channel = await resolveChannelFromRequest(request);

  const [{ products, total, facets }, categories] = await Promise.all([
    search({
      query,
      filters: { ...filters, channelId: channel.id },
      sort,
      page,
      limit: 24,
      locale,
      currency,
    }),
    listCategories({ locale }),
  ]);

  return {
    themeId,
    query,
    sort,
    page,
    filters,
    products,
    total,
    facets,
    categories,
    locale,
    currency,
  };
}
