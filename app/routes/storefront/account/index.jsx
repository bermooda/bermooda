import { useLoaderData, useRouteLoaderData } from 'react-router';

import { loadAccountDashboard } from '#/core/storefront/account.server';
import { toReactRouterResult } from '#/core/storefront/react-router.server';
import { getStorefrontComponent } from '#/core/themes/storefront-components';

export async function loader({ request }) {
  return toReactRouterResult(await loadAccountDashboard({ request }));
}

export function meta() {
  return [{ title: 'My Account' }];
}

export default function AccountIndexRoute() {
  const data = useLoaderData();
  const layoutData = useRouteLoaderData('routes/storefront/account/_layout');
  const themeId = layoutData?.themeId;
  const AccountDashboard = getStorefrontComponent('AccountDashboard', themeId);
  if (!AccountDashboard) {
    throw new Error('AccountDashboard theme component not found');
  }
  return <AccountDashboard {...data} customer={layoutData?.customer} />;
}
