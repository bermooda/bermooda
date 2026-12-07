// Storefront home page data.

import { listProducts, listCategories } from '#/core/catalog/index.server';
import { attachReviewSummaries } from '#/core/reviews/index.server';
import {
  buildOrganizationJsonLd,
  buildSiteMeta,
  buildWebSiteJsonLd,
} from '#/core/seo/index.server';
import { loadStorefrontPageContext } from '#/core/storefront/page-context.server';
import { getSlotBlocksMap } from '#/core/themes/index.server';

/**
 * Home page: featured products, categories, slot blocks, JSON-LD and meta tags.
 *
 * @param {{ request: Request }} args
 */
export async function loadHomePage({ request }) {
  const { themeId, locale, currency, themeSettings } =
    await loadStorefrontPageContext(request);

  const [{ products: rawProducts }, categories, slotBlocks] = await Promise.all(
    [
      listProducts({ locale, currency, limit: 12, published: true }),
      listCategories({ locale }),
      getSlotBlocksMap(['home.hero', 'home.featured']),
    ]
  );

  const products = await attachReviewSummaries(rawProducts);

  const [organization, webSite, metaTags] = await Promise.all([
    buildOrganizationJsonLd(request),
    buildWebSiteJsonLd(request),
    buildSiteMeta({ request, path: '/' }),
  ]);

  return {
    themeId,
    products,
    categories,
    locale,
    currency,
    themeSettings,
    slotBlocks,
    jsonLd: [organization, webSite],
    metaTags,
  };
}
