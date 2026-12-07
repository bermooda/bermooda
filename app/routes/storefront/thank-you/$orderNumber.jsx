import { useLoaderData } from 'react-router';

import { loadThankYouPage } from '#/core/storefront/checkout.server';
import { toReactRouterJson } from '#/core/storefront/react-router.server';
import { getStorefrontComponent } from '#/core/themes/storefront-components';

export async function loader({ request, params }) {
  return toReactRouterJson(loadThankYouPage, { request, params });
}

export function meta({ loaderData }) {
  return [
    { title: `Order ${loaderData?.order?.orderNumber ?? ''} – Thank you!` },
  ];
}

export default function ThankYouRoute() {
  const { themeId, ...data } = useLoaderData();
  const CheckoutThankYouPage = getStorefrontComponent(
    'CheckoutThankYouPage',
    themeId
  );
  if (!CheckoutThankYouPage)
    throw new Error('CheckoutThankYouPage theme component not found');
  return <CheckoutThankYouPage {...data} />;
}
