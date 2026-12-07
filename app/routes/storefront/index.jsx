import { useLoaderData } from 'react-router';

import { loadHomePage } from '#/core/storefront/home.server';
import { toReactRouterResult } from '#/core/storefront/react-router.server';
import { getStorefrontComponent } from '#/core/themes/storefront-components';
import { JsonLd } from '#/components/seo/json-ld';

export async function loader({ request }) {
  return toReactRouterResult(await loadHomePage({ request }));
}

export function meta({ loaderData }) {
  if (!loaderData?.metaTags) {
    return [{ title: 'bermooda' }];
  }
  return loaderData.metaTags;
}

export default function StorefrontIndexRoute() {
  const { themeId, ...data } = useLoaderData();
  const HomePage = getStorefrontComponent('HomePage', themeId);
  if (!HomePage) throw new Error('HomePage theme component not found');
  return (
    <>
      <JsonLd data={data.jsonLd} />
      <HomePage {...data} />
    </>
  );
}
