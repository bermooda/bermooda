import { useLoaderData } from 'react-router';

import { loadResetPasswordPage } from '#/core/storefront/account-auth.server';
import { toReactRouterResult } from '#/core/storefront/react-router.server';
import { getStorefrontComponent } from '#/core/themes/storefront-components';

export async function loader({ request }) {
  return toReactRouterResult(await loadResetPasswordPage({ request }));
}

export function meta() {
  return [{ title: 'Reset Password' }];
}

export default function AccountResetPasswordRoute() {
  const { themeId, ...data } = useLoaderData();
  const ResetPasswordPage = getStorefrontComponent(
    'ResetPasswordPage',
    themeId
  );
  if (!ResetPasswordPage)
    throw new Error('ResetPasswordPage theme component not found');
  return <ResetPasswordPage {...data} />;
}
