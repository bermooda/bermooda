import { useLoaderData, useRouteLoaderData } from 'react-router';

import { loadAccountLoyaltyPage } from '#/core/storefront/account.server';
import { toReactRouterResult } from '#/core/storefront/react-router.server';
import { getStorefrontComponent } from '#/core/themes/storefront-components';

export async function loader({ request }) {
  return toReactRouterResult(await loadAccountLoyaltyPage({ request }));
}

export function meta() {
  return [{ title: 'Loyalty Rewards' }];
}

export default function AccountLoyaltyRoute() {
  const data = useLoaderData();
  const layoutData = useRouteLoaderData('routes/storefront/account/_layout');
  const themeId = layoutData?.themeId ?? data.themeId;
  const AccountLoyaltyPage = getStorefrontComponent(
    'AccountLoyaltyPage',
    themeId
  );
  if (!AccountLoyaltyPage) {
    throw new Error('AccountLoyaltyPage theme component not found');
  }
  return <AccountLoyaltyPage {...data} customer={layoutData?.customer} />;
}
