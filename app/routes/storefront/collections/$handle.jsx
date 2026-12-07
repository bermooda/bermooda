import { useLoaderData } from 'react-router';

import { loadCollectionPage } from '#/core/storefront/catalog.server';
import { toReactRouterResult } from '#/core/storefront/react-router.server';
import { getStorefrontComponent } from '#/core/themes/storefront-components';
import { JsonLd } from '#/components/seo/json-ld';

export async function loader({ request, params }) {
  return toReactRouterResult(await loadCollectionPage({ request, params }));
}

export function meta({ loaderData }) {
  if (!loaderData?.metaTags) return [{ title: 'Collection not found' }];
  return loaderData.metaTags;
}

export default function CollectionRoute() {
  const { themeId, ...data } = useLoaderData();
  const CollectionPage = getStorefrontComponent('CollectionPage', themeId);
  if (!CollectionPage) {
    throw new Error('CollectionPage theme component not found');
  }
  return (
    <>
      <JsonLd data={data.jsonLd} />
      <CollectionPage {...data} />
    </>
  );
}
