import { Outlet, useLoaderData } from 'react-router';

import { loadAccountLayout } from '#/core/storefront/layout.server';
import { toReactRouterResult } from '#/core/storefront/react-router.server';
import { getStorefrontComponent } from '#/core/themes/storefront-components';

export async function loader({ request }) {
  return toReactRouterResult(await loadAccountLayout({ request }));
}

export default function AccountLayoutRoute() {
  const { customer, themeId } = useLoaderData();
  const AccountLayout = getStorefrontComponent('AccountLayout', themeId);
  if (!AccountLayout)
    throw new Error('AccountLayout theme component not found');
  return (
    <AccountLayout customer={customer}>
      <Outlet />
    </AccountLayout>
  );
}
