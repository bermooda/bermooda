import { useLoaderData } from 'react-router';

import { loadRegisterPage } from '#/core/storefront/account-auth.server';
import { toReactRouterResult } from '#/core/storefront/react-router.server';
import { getStorefrontComponent } from '#/core/themes/storefront-components';

export async function loader({ request }) {
  return toReactRouterResult(await loadRegisterPage({ request }));
}

export function meta() {
  return [{ title: 'Create Account' }];
}

export default function AccountRegisterRoute() {
  const { themeId, ...data } = useLoaderData();
  const RegisterPage = getStorefrontComponent('RegisterPage', themeId);
  if (!RegisterPage) throw new Error('RegisterPage theme component not found');
  return <RegisterPage {...data} />;
}
