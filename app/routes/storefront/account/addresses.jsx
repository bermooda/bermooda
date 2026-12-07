import { useLoaderData, useRouteLoaderData } from 'react-router';

import {
  accountAddressesAction,
  loadAccountAddressesPage,
} from '#/core/storefront/account.server';
import { toReactRouterResult } from '#/core/storefront/react-router.server';
import { getStorefrontComponent } from '#/core/themes/storefront-components';

export async function loader({ request }) {
  return toReactRouterResult(await loadAccountAddressesPage({ request }));
}

export async function action({ request }) {
  return toReactRouterResult(await accountAddressesAction({ request }));
}

export function meta() {
  return [{ title: 'My Addresses' }];
}

export default function AccountAddressesRoute() {
  const data = useLoaderData();
  const layoutData = useRouteLoaderData('routes/storefront/account/_layout');
  const AccountAddressesPage = getStorefrontComponent(
    'AccountAddressesPage',
    data.themeId
  );
  if (!AccountAddressesPage) {
    throw new Error('AccountAddressesPage theme component not found');
  }
  return <AccountAddressesPage {...data} customer={layoutData?.customer} />;
}
