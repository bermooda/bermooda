// app/routes/storefront/account/wishlist.jsx

import { useLoaderData, useActionData, useRouteLoaderData } from 'react-router';

import {
  accountWishlistAction,
  loadAccountWishlistPage,
} from '#/core/storefront/account.server';
import { toReactRouterResult } from '#/core/storefront/react-router.server';
import { getStorefrontComponent } from '#/core/themes/storefront-components';

export async function loader({ request }) {
  return toReactRouterResult(await loadAccountWishlistPage({ request }));
}

export async function action({ request }) {
  return toReactRouterResult(await accountWishlistAction({ request }));
}

export function meta() {
  return [{ title: 'Wishlist' }];
}

export default function AccountWishlistRoute() {
  const data = useLoaderData();
  const actionData = useActionData();
  const layoutData = useRouteLoaderData('routes/storefront/account/_layout');
  const themeId = layoutData?.themeId;
  const AccountWishlistPage = getStorefrontComponent(
    'AccountWishlistPage',
    themeId
  );
  if (!AccountWishlistPage) {
    throw new Error('AccountWishlistPage theme component not found');
  }
  return (
    <AccountWishlistPage
      {...data}
      actionData={actionData}
      customer={layoutData?.customer}
    />
  );
}
