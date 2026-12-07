import { useLoaderData, useRouteLoaderData } from 'react-router';

import { loadAccountOrdersPage } from '#/core/storefront/account.server';
import { toReactRouterResult } from '#/core/storefront/react-router.server';
import { getStorefrontComponent } from '#/core/themes/storefront-components';

export async function loader({ request }) {
  return toReactRouterResult(await loadAccountOrdersPage({ request }));
}

export function meta() {
  return [{ title: 'My Orders' }];
}

export default function AccountOrdersRoute() {
  const data = useLoaderData();
  const layoutData = useRouteLoaderData('routes/storefront/account/_layout');
  const themeId = layoutData?.themeId;
  const AccountOrdersPage = getStorefrontComponent(
    'AccountOrdersPage',
    themeId
  );
  if (!AccountOrdersPage) {
    throw new Error('AccountOrdersPage theme component not found');
  }
  return <AccountOrdersPage {...data} customer={layoutData?.customer} />;
}
