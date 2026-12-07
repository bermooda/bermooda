import { signOutCustomer } from '#/core/storefront/account-auth.server';
import { toReactRouterResult } from '#/core/storefront/react-router.server';

export async function loader({ request }) {
  return toReactRouterResult(await signOutCustomer({ request }));
}

export async function action({ request }) {
  return toReactRouterResult(await signOutCustomer({ request }));
}

export default function AccountLogoutRoute() {
  return null;
}
