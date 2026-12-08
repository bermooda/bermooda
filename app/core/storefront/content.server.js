// Storefront CMS pages.

import { getPageBySlug } from '#/core/content/index.server.js';
import {
  buildBreadcrumbJsonLd,
  buildPageMeta,
  buildWebPageJsonLd,
} from '#/core/seo/index.server.js';
import { loadStorefrontPageContext } from '#/core/storefront/page-context.server.js';

/**
 * Published CMS page. A 404 response when it does not exist.
 *
 * @param {{ request: Request, params: Record<string, string | undefined> }} args
 */
export async function loadContentPage({ request, params }) {
  const { themeId, locale } = await loadStorefrontPageContext(request);
  const page = await getPageBySlug(params.slug, {
    locale,
    requirePublished: true,
  });

  if (!page) {
    return new Response('Page not found', { status: 404 });
  }

  const path = `/${params.slug}`;
  const breadcrumb = buildBreadcrumbJsonLd(
    [
      { name: 'Home', url: '/' },
      { name: page.title, url: path },
    ],
    request
  );
  const webPage = buildWebPageJsonLd(page, { request, path });

  return {
    themeId,
    page,
    locale,
    path,
    jsonLd: [breadcrumb, webPage],
    metaTags: await buildPageMeta({ page, request, path }),
  };
}
