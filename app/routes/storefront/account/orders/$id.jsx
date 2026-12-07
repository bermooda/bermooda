import { useLoaderData, useRouteLoaderData } from 'react-router';

import { loadAccountOrderPage } from '#/core/storefront/account.server';
import { toReactRouterResult } from '#/core/storefront/react-router.server';
import { getStorefrontComponent } from '#/core/themes/storefront-components';

export async function loader({ request, params }) {
  return toReactRouterResult(await loadAccountOrderPage({ request, params }));
}

export function meta() {
  return [{ title: 'Order Detail' }];
}

export default function AccountOrderDetailRoute() {
  const data = useLoaderData();
  const layoutData = useRouteLoaderData('routes/storefront/account/_layout');
  const AccountOrderDetailPage = getStorefrontComponent(
    'AccountOrderDetailPage',
    layoutData?.themeId ?? data.themeId
  );
  if (!AccountOrderDetailPage) {
    throw new Error('AccountOrderDetailPage theme component not found');
  }
  return <AccountOrderDetailPage {...data} customer={layoutData?.customer} />;
}
