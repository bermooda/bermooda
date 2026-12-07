import { useLoaderData } from 'react-router';

import { loadLoginPage } from '#/core/storefront/account-auth.server';
import { toReactRouterResult } from '#/core/storefront/react-router.server';
import { getStorefrontComponent } from '#/core/themes/storefront-components';

export async function loader({ request }) {
  return toReactRouterResult(await loadLoginPage({ request }));
}

export function meta() {
  return [{ title: 'Sign In' }];
}

export default function AccountLoginRoute() {
  const { themeId, ...data } = useLoaderData();
  const LoginPage = getStorefrontComponent('LoginPage', themeId);
  if (!LoginPage) throw new Error('LoginPage theme component not found');
  return <LoginPage {...data} />;
}
