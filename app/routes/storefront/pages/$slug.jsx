import { useLoaderData } from 'react-router';

import { loadContentPage } from '#/core/storefront/content.server';
import { toReactRouterResult } from '#/core/storefront/react-router.server';
import { getStorefrontComponent } from '#/core/themes/storefront-components';
import { JsonLd } from '#/components/seo/json-ld';

export async function loader({ request, params }) {
  return toReactRouterResult(await loadContentPage({ request, params }));
}

export function meta({ loaderData }) {
  if (!loaderData?.metaTags) return [{ title: 'Page not found' }];
  return loaderData.metaTags;
}

export default function StorefrontPageRoute() {
  const { page, jsonLd, themeId } = useLoaderData();
  const PagePage = getStorefrontComponent('PagePage', themeId);
  if (!PagePage) throw new Error('PagePage theme component not found');

  return (
    <>
      <JsonLd data={jsonLd} />
      <PagePage page={page} />
    </>
  );
}
