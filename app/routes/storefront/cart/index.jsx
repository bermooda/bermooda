import { useLoaderData } from 'react-router';

import { cartPageAction, loadCartPage } from '#/core/storefront/cart.server';
import { toReactRouterResult } from '#/core/storefront/react-router.server';
import { getStorefrontComponent } from '#/core/themes/storefront-components';

export async function loader({ request }) {
  return toReactRouterResult(await loadCartPage({ request }));
}

export async function action({ request }) {
  return toReactRouterResult(await cartPageAction({ request }));
}

export function meta() {
  return [{ title: 'Cart' }];
}

export default function CartRoute() {
  const { themeId, ...data } = useLoaderData();
  const CartPage = getStorefrontComponent('CartPage', themeId);
  if (!CartPage) {
    throw new Error('CartPage theme component not found');
  }
  return <CartPage {...data} />;
}
