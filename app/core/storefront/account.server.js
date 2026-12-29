// Storefront customer account pages.

import { redirect } from 'remix/response/redirect';

import { getCustomerSession } from '#/libs/auth/customer/index.server.js';
import { buildLoginRedirectUrl } from '#/libs/auth/shared/index.server.js';
import { parsePage } from '#/libs/db/pagination/index.server.js';
import { handleError } from '#/libs/error/index.server.js';
import { parseAddressInput } from '#/core/address-validation/index.server.js';
import {
  listOrders,
  getOrder,
  listAddresses,
  addAddress,
  updateAddress,
  deleteAddress,
  setDefaultAddress,
  updateCustomer,
} from '#/core/customers/index.server.js';
import {
  getCustomerLoyaltySummary,
  getOrCreateReferralCode,
  listLoyaltyTransactions,
} from '#/core/loyalty/index.server.js';
import {
  parseReturnLinesFromForm,
  requestReturn,
} from '#/core/returns/index.server.js';
import { loadStorefrontPageContext } from '#/core/storefront/page-context.server.js';
import { getSlotBlocksMap } from '#/core/themes/index.server.js';
import {
  addToWishlist,
  listWishlistItems,
  mapWishlistActionError,
  parseWishlistFromForm,
  removeFromWishlist,
} from '#/core/wishlists/index.server.js';

/**
 * Account dashboard: recent orders and slot blocks.
 *
 * @param {{ request: Request }} args
 */
export async function loadAccountDashboard({ request }) {
  const { themeId, locale } = await loadStorefrontPageContext(request);
  const session = await getCustomerSession(request);
  const customer = session?.user ?? null;

  const recentOrdersResult = customer
    ? await listOrders(customer.id, { page: 1, limit: 5 })
    : { orders: [] };
  const slotBlocks = await getSlotBlocksMap(['account.dashboard']);

  return {
    themeId,
    recentOrders: recentOrdersResult.orders,
    locale,
    slotBlocks,
  };
}

/**
 * The customer's orders, paginated.
 *
 * @param {{ request: Request }} args
 */
export async function loadAccountOrdersPage({ request }) {
  const { themeId, locale, currency } =
    await loadStorefrontPageContext(request);
  const session = await getCustomerSession(request);
  const customer = session?.user ?? null;

  const url = new URL(request.url);
  const page = parsePage(url.searchParams.get('page'));

  const ordersData = customer
    ? await listOrders(customer.id, { page, limit: 20 })
    : { orders: [], total: 0 };

  return {
    themeId,
    ordersData,
    page,
    locale,
    currency,
  };
}

/**
 * One of the customer's orders.
 *
 * @param {{ request: Request, params: Record<string, string | undefined> }} args
 */
export async function loadAccountOrderPage({ request, params }) {
  const { themeId, locale, currency } =
    await loadStorefrontPageContext(request);
  const session = await getCustomerSession(request);
  const customer = session?.user ?? null;

  const order = customer ? await getOrder(params.id, customer.id) : null;

  return {
    themeId,
    orderId: params.id,
    order,
    locale,
    currency,
  };
}

/**
 * Return request form for one of the customer's orders. Redirects to sign in,
 * or to the orders list for an unknown order.
 *
 * @param {{ request: Request, params: Record<string, string | undefined> }} args
 */
export async function loadOrderReturnPage({ request, params }) {
  const session = await getCustomerSession(request);
  const customer = session?.user ?? null;
  if (!customer) {
    return redirect(buildLoginRedirectUrl('/account/login', request), 302);
  }

  const order = await getOrder(params.id, customer.id);
  if (!order) {
    return redirect('/account/orders');
  }

  return {
    order: {
      id: order.id,
      orderNumber: order.orderNumber,
      lines: order.lines.map((l) => ({
        id: l.id,
        title: l.title,
        quantity: l.quantity,
        returnedQuantity: l.returnedQuantity ?? 0,
        available: l.quantity - (l.returnedQuantity ?? 0),
      })),
    },
  };
}

/**
 * Submits a return request and redirects to the order.
 *
 * @param {{ request: Request, params: Record<string, string | undefined> }} args
 */
export async function orderReturnAction({ request, params }) {
  const session = await getCustomerSession(request);
  const customer = session?.user ?? null;
  if (!customer) {
    return redirect(buildLoginRedirectUrl('/account/login', request), 302);
  }

  const formData = await request.formData();
  const reason = formData.get('reason')?.toString().trim() || undefined;
  const lines = parseReturnLinesFromForm(formData);

  try {
    const returnRecord = await requestReturn(params.id, {
      customerId: customer.id,
      reason,
      lines,
    });
    return redirect(`/account/orders/${params.id}?return=${returnRecord.id}`);
  } catch (err) {
    if (err.code && err.message) {
      return { error: err.message };
    }
    return handleError(err, {
      source: 'storefront.account.return',
      userMessage: 'Could not submit return request.',
    });
  }
}

/**
 * The customer's saved addresses.
 *
 * @param {{ request: Request }} args
 */
export async function loadAccountAddressesPage({ request }) {
  const { themeId, locale } = await loadStorefrontPageContext(request);
  const session = await getCustomerSession(request);
  const customer = session?.user ?? null;

  const addresses = customer ? await listAddresses(customer.id) : [];
  return {
    themeId,
    addresses,
    locale,
  };
}

/**
 * Address book forms, by `intent`: `add`, `edit`, `delete`, `setDefault`.
 *
 * @param {{ request: Request }} args
 */
export async function accountAddressesAction({ request }) {
  const session = await getCustomerSession(request);
  const customer = session?.user ?? null;
  if (!customer) return { error: 'Not authenticated' };

  const formData = await request.formData();
  const intent = formData.get('intent');
  const addressId = formData.get('addressId');

  const data = parseAddressInput(formData);

  try {
    if (intent === 'add') {
      await addAddress(customer.id, data);
    } else if (intent === 'edit' && addressId) {
      await updateAddress(addressId, customer.id, data);
    } else if (intent === 'delete' && addressId) {
      await deleteAddress(addressId, customer.id);
    } else if (intent === 'setDefault' && addressId) {
      await setDefaultAddress(addressId, customer.id);
    }
  } catch (err) {
    return handleError(err, {
      source: 'storefront.account.addresses',
      userMessage: 'Could not update address.',
    });
  }

  return null;
}

/**
 * Profile page.
 *
 * @param {{ request: Request }} args
 */
export async function loadAccountProfilePage({ request }) {
  const { themeId, locale } = await loadStorefrontPageContext(request);
  return {
    themeId,
    locale,
  };
}

/**
 * Profile form (`intent=updateName`).
 *
 * @param {{ request: Request }} args
 */
export async function accountProfileAction({ request }) {
  const session = await getCustomerSession(request);
  const customer = session?.user ?? null;
  if (!customer) return { error: 'Not authenticated' };

  const formData = await request.formData();
  const intent = formData.get('intent');

  try {
    if (intent === 'updateName') {
      const name = formData.get('name');
      if (name) {
        await updateCustomer(customer.id, { name });
      }
    }
  } catch (err) {
    return handleError(err, {
      source: 'storefront.account.profile',
      userMessage: 'Could not update profile.',
    });
  }

  return { success: true };
}

/**
 * The customer's wishlist.
 *
 * @param {{ request: Request }} args
 */
export async function loadAccountWishlistPage({ request }) {
  const { themeId, locale } = await loadStorefrontPageContext(request);
  const session = await getCustomerSession(request);
  const customer = session?.user ?? null;

  const itemsData = customer
    ? await listWishlistItems({
        customerId: customer.id,
        limit: 100,
        locale,
      })
    : { items: [], total: 0 };

  return {
    themeId,
    itemsData,
    locale,
  };
}

/**
 * Adds or removes a wishlist item.
 *
 * @param {{ request: Request }} args
 */
export async function accountWishlistAction({ request }) {
  const session = await getCustomerSession(request);
  const customer = session?.user ?? null;
  if (!customer) return { ok: false, error: 'Not authenticated' };

  const formData = await request.formData();

  try {
    const { variantId, intent } = parseWishlistFromForm(formData, {
      customerId: customer.id,
    });

    if (intent === 'add') {
      await addToWishlist(customer.id, variantId);
      return { ok: true };
    }

    await removeFromWishlist(customer.id, variantId);
    return { ok: true };
  } catch (err) {
    return mapWishlistActionError(err, { style: 'account' });
  }
}

/**
 * Loyalty balance, transactions and referral code. Redirects to sign in.
 *
 * @param {{ request: Request }} args
 */
export async function loadAccountLoyaltyPage({ request }) {
  const session = await getCustomerSession(request);
  if (!session?.user) {
    return redirect(buildLoginRedirectUrl('/account/login', request), 302);
  }

  const customerId = session.user.id;
  const [
    { themeId, locale, currency },
    loyalty,
    { transactions },
    referralCode,
  ] = await Promise.all([
    loadStorefrontPageContext(request),
    getCustomerLoyaltySummary(customerId),
    listLoyaltyTransactions(customerId, { limit: 20 }),
    getOrCreateReferralCode(customerId),
  ]);

  return {
    themeId,
    locale,
    currency,
    config: loyalty.config,
    balance: loyalty.balance,
    valueCents: loyalty.valueCents,
    transactions,
    referralCode: referralCode.code,
  };
}
