// app/core/gdpr/export.server.js
// A customer's personal data as a portable JSON bundle.

import { inArray, or } from 'drizzle-orm';

import { normalizeEmail } from '#/utils/email.js';
import db from '#/libs/db/index.server.js';
import { parseConsent } from '#/core/gdpr/consent.server.js';
import { emailIs, ownedByOrGuest } from '#/core/gdpr/match.server.js';

// Leave out what gives access to something: cart and session tokens, password
// hashes, OAuth tokens, two-factor secrets and gift card codes.
const CUSTOMER_WITH = /** @type {const} */ ({
  addresses: true,
  carts: { columns: { token: false }, with: { lines: true } },
  sessions: { columns: { token: false, customerId: false } },
  accounts: { columns: { providerId: true, createdAt: true } },
  returns: { with: { lines: true } },
  reviews: true,
  wishlists: { with: { items: true } },
  storeCreditLedger: true,
  loyaltyTransactions: true,
  referralCode: true,
  referredBy: { columns: { createdAt: true, rewardGrantedAt: true } },
  giftCards: true,
  subscriptions: {
    with: {
      plan: { columns: { name: true, interval: true, intervalCount: true } },
    },
  },
  groupMemberships: {
    columns: { createdAt: true },
    with: { group: { columns: { name: true } } },
  },
  companyMemberships: {
    columns: { role: true, createdAt: true },
    with: { company: { columns: { name: true, taxId: true } } },
  },
  quotes: { with: { lines: true } },
  campaignDeliveries: {
    columns: { email: true, status: true, sentAt: true, createdAt: true },
    with: { campaign: { columns: { name: true, subject: true } } },
  },
});

const ORDER_WITH = /** @type {const} */ ({
  lines: true,
  refunds: true,
  discounts: true,
  shipments: true,
});

/**
 * Export the personal data the shop stores about a customer.
 *
 * Rows without a customer that carry the same email (guest orders, checkouts
 * and stock alerts) are included only when the customer verified that email:
 * anyone can open an account with someone else's address.
 *
 * @param {string} customerId
 */
export async function exportCustomerData(customerId) {
  const customer = await db.query.customer.findFirst({
    where: { id: customerId },
    with: CUSTOMER_WITH,
  });

  if (!customer) {
    throw Object.assign(new Error('Customer not found'), { code: 'NOT_FOUND' });
  }

  const guestEmail = customer.emailVerified
    ? normalizeEmail(customer.email)
    : null;
  const person = { customerId, email: guestEmail };

  const [orders, checkouts, backInStockSubscriptions, abandonedCartEmails] =
    await Promise.all([
      db.query.order.findMany({
        where: { RAW: (order) => ownedByOrGuest(order, person) },
        with: ORDER_WITH,
        orderBy: { createdAt: 'asc' },
      }),
      db.query.checkoutSession.findMany({
        where: { RAW: (checkout) => ownedByOrGuest(checkout, person) },
        columns: { giftCardCode: false },
      }),
      db.query.backInStockSubscription.findMany({
        where: { RAW: (alert) => ownedByOrGuest(alert, person) },
      }),
      db.query.abandonedCartSend.findMany({
        where: {
          RAW: (send) =>
            or(
              inArray(
                send.cartId,
                customer.carts.map((cart) => cart.id)
              ),
              guestEmail ? emailIs(send.email, guestEmail) : undefined
            ),
        },
        columns: { email: true, sentAt: true },
      }),
    ]);

  return {
    exportedAt: new Date().toISOString(),
    includesGuestRecords: Boolean(guestEmail),
    customer: {
      id: customer.id,
      email: customer.email,
      name: customer.name,
      phone: customer.phone,
      image: customer.image,
      preferredLocale: customer.preferredLocale,
      emailVerified: customer.emailVerified,
      consent: parseConsent(customer.consentJson),
      createdAt: customer.createdAt.toISOString(),
      erasedAt: customer.erasedAt?.toISOString() ?? null,
    },
    addresses: customer.addresses,
    orders,
    returns: customer.returns,
    carts: customer.carts,
    checkouts,
    reviews: customer.reviews,
    wishlists: customer.wishlists,
    backInStockSubscriptions,
    storeCreditLedger: customer.storeCreditLedger,
    loyaltyTransactions: customer.loyaltyTransactions,
    referralCode: customer.referralCode,
    referredBy: customer.referredBy,
    giftCards: customer.giftCards.map(({ code, ...giftCard }) => ({
      ...giftCard,
      codeLastFour: code.slice(-4),
    })),
    subscriptions: customer.subscriptions,
    customerGroups: customer.groupMemberships,
    companies: customer.companyMemberships,
    quotes: customer.quotes,
    campaignEmails: customer.campaignDeliveries,
    abandonedCartEmails,
    signInMethods: customer.accounts,
    sessions: customer.sessions,
    activeSessions: customer.sessions.length,
  };
}
