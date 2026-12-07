import { useLoaderData } from 'react-router';

import { loadCategoryPage } from '#/core/storefront/catalog.server';
import { toReactRouterResult } from '#/core/storefront/react-router.server';
import { getStorefrontComponent } from '#/core/themes/storefront-components';
import { JsonLd } from '#/components/seo/json-ld';

export async function loader({ request, params }) {
  return toReactRouterResult(await loadCategoryPage({ request, params }));
}

export function meta({ loaderData }) {
  if (!loaderData?.metaTags) return [{ title: 'Category not found' }];
  return loaderData.metaTags;
}

export default function CategoryRoute() {
  const { themeId, ...data } = useLoaderData();
  const CategoryPage = getStorefrontComponent('CategoryPage', themeId);
  if (!CategoryPage) throw new Error('CategoryPage theme component not found');
  return (
    <>
      <JsonLd data={data.jsonLd} />
      <CategoryPage {...data} />
    </>
  );
}
