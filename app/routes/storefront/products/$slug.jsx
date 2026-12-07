import { useActionData, useLoaderData } from 'react-router';

import {
  loadProductPage,
  productPageAction,
} from '#/core/storefront/product.server';
import { toReactRouterResult } from '#/core/storefront/react-router.server';
import { getStorefrontComponent } from '#/core/themes/storefront-components';
import { JsonLd } from '#/components/seo/json-ld';

export async function loader({ request, params }) {
  return toReactRouterResult(await loadProductPage({ request, params }));
}

export async function action({ request, params }) {
  return toReactRouterResult(await productPageAction({ request, params }));
}

export function meta({ loaderData }) {
  if (!loaderData?.metaTags) return [{ title: 'Product not found' }];
  return loaderData.metaTags;
}

export default function ProductRoute() {
  const { themeId, ...data } = useLoaderData();
  const actionData = useActionData();
  const ProductPage = getStorefrontComponent('ProductPage', themeId);
  if (!ProductPage) throw new Error('ProductPage theme component not found');

  return (
    <>
      <JsonLd data={data.jsonLd} />
      <ProductPage {...data} actionData={actionData} />
    </>
  );
}
