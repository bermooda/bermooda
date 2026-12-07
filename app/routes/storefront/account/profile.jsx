import { useLoaderData, useRouteLoaderData } from 'react-router';

import {
  accountProfileAction,
  loadAccountProfilePage,
} from '#/core/storefront/account.server';
import { toReactRouterResult } from '#/core/storefront/react-router.server';
import { getStorefrontComponent } from '#/core/themes/storefront-components';

export async function loader({ request }) {
  return toReactRouterResult(await loadAccountProfilePage({ request }));
}

export async function action({ request }) {
  return toReactRouterResult(await accountProfileAction({ request }));
}

export function meta() {
  return [{ title: 'My Profile' }];
}

export default function AccountProfileRoute() {
  const data = useLoaderData();
  const layoutData = useRouteLoaderData('routes/storefront/account/_layout');
  const themeId = layoutData?.themeId;
  const AccountProfilePage = getStorefrontComponent(
    'AccountProfilePage',
    themeId
  );
  if (!AccountProfilePage) {
    throw new Error('AccountProfilePage theme component not found');
  }
  return <AccountProfilePage {...data} customer={layoutData?.customer} />;
}
