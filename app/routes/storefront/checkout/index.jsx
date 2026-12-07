import { useLoaderData } from 'react-router';

import {
  checkoutPageAction,
  loadCheckoutPage,
} from '#/core/storefront/checkout.server';
import {
  toReactRouterJson,
  toReactRouterResult,
} from '#/core/storefront/react-router.server';
import { getStorefrontComponent } from '#/core/themes/storefront-components';

export async function loader({ request }) {
  return toReactRouterJson(loadCheckoutPage, { request });
}

export async function action({ request }) {
  return toReactRouterResult(await checkoutPageAction({ request }));
}

export function meta() {
  return [{ title: 'Checkout' }];
}

export default function CheckoutRoute() {
  const { themeId, ...data } = useLoaderData();
  const CheckoutLayout = getStorefrontComponent('CheckoutLayout', themeId);
  if (!CheckoutLayout)
    throw new Error('CheckoutLayout theme component not found');
  return <CheckoutLayout {...data} />;
}
