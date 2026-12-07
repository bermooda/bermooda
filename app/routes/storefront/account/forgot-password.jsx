import { useLoaderData } from 'react-router';

import { loadForgotPasswordPage } from '#/core/storefront/account-auth.server';
import { toReactRouterResult } from '#/core/storefront/react-router.server';
import { getStorefrontComponent } from '#/core/themes/storefront-components';

export async function loader({ request }) {
  return toReactRouterResult(await loadForgotPasswordPage({ request }));
}

export function meta() {
  return [{ title: 'Forgot Password' }];
}

export default function AccountForgotPasswordRoute() {
  const { themeId, ...data } = useLoaderData();
  const ForgotPasswordPage = getStorefrontComponent(
    'ForgotPasswordPage',
    themeId
  );
  if (!ForgotPasswordPage)
    throw new Error('ForgotPasswordPage theme component not found');
  return <ForgotPasswordPage {...data} />;
}
