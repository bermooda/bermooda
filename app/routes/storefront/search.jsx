import { useLoaderData } from 'react-router';

import { loadSearchPage } from '#/core/storefront/catalog.server';
import { toReactRouterResult } from '#/core/storefront/react-router.server';
import { getStorefrontComponent } from '#/core/themes/storefront-components';

export async function loader({ request }) {
  return toReactRouterResult(await loadSearchPage({ request }));
}

export function meta({ loaderData }) {
  const q = loaderData?.query;
  const title = q ? `Search results for "${q}"` : 'Search';
  return [{ title }, { name: 'robots', content: 'noindex' }];
}

export default function SearchRoute() {
  const { themeId, ...data } = useLoaderData();
  const SearchPage = getStorefrontComponent('SearchPage', themeId);
  if (!SearchPage) throw new Error('SearchPage theme component not found');
  return <SearchPage {...data} />;
}
