// app/core/gdpr/index.server.js
// GDPR data export, erasure, and consent/cookie management hooks.

import { eq } from 'drizzle-orm';

import db from '#/libs/db/index.server.js';
import {
  Address,
  Cart,
  Customer,
  CustomerAccount,
  CustomerSession,
  CustomerTwoFactor,
  Order,
} from '#/libs/db/schema/index.server.js';

const ANONYMIZED_EMAIL_DOMAIN = 'anonymized.invalid';

export const DEFAULT_CONSENT = {
  necessary: true,
  analytics: false,
  marketing: false,
  updatedAt: null,
};

const CUSTOMER_DATA_EXPORT_WITH = /** @type {const} */ ({
  addresses: true,
  orders: {
    with: {
      lines: true,
      refunds: true,
      discounts: true,
    },
  },
  carts: {
    with: { lines: true },
  },
  sessions: {
    columns: {
      id: true,
      expiresAt: true,
      createdAt: true,
    },
  },
});

// ---------------------------------------------------------------------------
// Consent parsing
// ---------------------------------------------------------------------------

/**
 * Parse a consent JSON blob from the customer record.
 * @param {string|null|undefined} consentJson
 */
export function parseConsent(consentJson) {
  if (!consentJson) return { ...DEFAULT_CONSENT };
  try {
    const parsed = JSON.parse(consentJson);
    return { ...DEFAULT_CONSENT, ...parsed };
  } catch {
    return { ...DEFAULT_CONSENT };
  }
}

/**
 * Whether stored consent allows marketing communications.
 *
 * @param {string|null|undefined} consentJson
 */
export function hasMarketingConsent(consentJson) {
  return parseConsent(consentJson).marketing;
}

/**
 * Parse the storefront consent cookie value.
 * Hook for themes/plugins — returns normalized consent flags.
 *
 * @param {string|null|undefined} cookieValue
 */
export function parseConsentCookie(cookieValue) {
  if (!cookieValue) return { ...DEFAULT_CONSENT };
  try {
    const parsed = JSON.parse(decodeURIComponent(cookieValue));
    return {
      necessary: true,
      analytics: Boolean(parsed.analytics),
      marketing: Boolean(parsed.marketing),
      updatedAt: parsed.updatedAt ?? null,
    };
  } catch {
    return { ...DEFAULT_CONSENT };
  }
}

/**
 * Build a Set-Cookie value for consent preferences.
 *
 * @param {{ analytics?: boolean, marketing?: boolean }} consents
 * @returns {string}
 */
export function buildConsentCookieValue(consents) {
  return encodeURIComponent(
    JSON.stringify({
      analytics: Boolean(consents.analytics),
      marketing: Boolean(consents.marketing),
      updatedAt: new Date().toISOString(),
    })
  );
}

/**
 * Parse admin/API consent update payload.
 *
 * @param {object} input
 * @returns {{ analytics?: boolean, marketing?: boolean }}
 */
export function parseUpdateConsentInput(input = {}) {
  const result = {};

  if (input.analytics !== undefined) {
    result.analytics =
      input.analytics === true ||
      input.analytics === 'on' ||
      input.analytics === 'true';
  }

  if (input.marketing !== undefined) {
    result.marketing =
      input.marketing === true ||
      input.marketing === 'on' ||
      input.marketing === 'true';
  }

  return result;
}

/**
 * Parse consent flags from an HTML form submission.
 *
 * @param {FormData} formData
 * @returns {{ analytics: boolean, marketing: boolean }}
 */
export function parseUpdateConsentFormData(formData) {
  return {
    analytics: formData.get('analytics') === 'on',
    marketing: formData.get('marketing') === 'on',
  };
}

/**
 * Load parsed consent and erasure state for a customer.
 *
 * @param {string} customerId
 */
export async function getCustomerConsentSummary(customerId) {
  const customer = await db.query.customer.findFirst({
    where: { id: customerId },
    columns: { id: true, consentJson: true, erasedAt: true },
  });

  if (!customer) {
    throw Object.assign(new Error('Customer not found'), { code: 'NOT_FOUND' });
  }

  return {
    customerId: customer.id,
    consent: parseConsent(customer.consentJson),
    erasedAt: customer.erasedAt?.toISOString() ?? null,
  };
}

// ---------------------------------------------------------------------------
// Data export
// ---------------------------------------------------------------------------

/**
 * Export all personal data for a customer as a portable JSON bundle.
 *
 * @param {string} customerId
 */
export async function exportCustomerData(customerId) {
  const customer = await db.query.customer.findFirst({
    where: { id: customerId },
    with: CUSTOMER_DATA_EXPORT_WITH,
  });

  if (!customer) {
    throw Object.assign(new Error('Customer not found'), { code: 'NOT_FOUND' });
  }

  return {
    exportedAt: new Date().toISOString(),
    customer: {
      id: customer.id,
      email: customer.email,
      name: customer.name,
      phone: customer.phone,
      preferredLocale: customer.preferredLocale,
      emailVerified: customer.emailVerified,
      consent: parseConsent(customer.consentJson),
      createdAt: customer.createdAt.toISOString(),
      erasedAt: customer.erasedAt?.toISOString() ?? null,
    },
    addresses: customer.addresses,
    orders: customer.orders.map((order) => ({
      ...order,
      createdAt: order.createdAt.toISOString(),
      updatedAt: order.updatedAt.toISOString(),
    })),
    carts: customer.carts,
    activeSessions: customer.sessions.length,
  };
}

// ---------------------------------------------------------------------------
// Consent updates
// ---------------------------------------------------------------------------

/**
 * Update stored consent preferences for a customer.
 *
 * @param {string} customerId
 * @param {{ analytics?: boolean, marketing?: boolean }} consents
 */
export async function updateCustomerConsent(customerId, consents) {
  const customer = await db.query.customer.findFirst({
    where: { id: customerId },
    columns: { consentJson: true },
  });

  if (!customer) {
    throw Object.assign(new Error('Customer not found'), { code: 'NOT_FOUND' });
  }

  const current = parseConsent(customer.consentJson);
  const next = {
    ...current,
    analytics:
      consents.analytics !== undefined
        ? Boolean(consents.analytics)
        : current.analytics,
    marketing:
      consents.marketing !== undefined
        ? Boolean(consents.marketing)
        : current.marketing,
    updatedAt: new Date().toISOString(),
  };

  await db
    .update(Customer)
    .set({ consentJson: JSON.stringify(next) })
    .where(eq(Customer.id, customerId));

  return next;
}

// ---------------------------------------------------------------------------
// Erasure
// ---------------------------------------------------------------------------

/**
 * Strip PII from a JSON address blob while preserving structure.
 * @param {string|null} json
 */
function anonymizeAddressJson(json) {
  if (!json) return json;
  try {
    const addr = JSON.parse(json);
    return JSON.stringify({
      ...addr,
      firstName: 'Anonymized',
      lastName: 'Customer',
      company: null,
      line1: 'Redacted',
      line2: null,
      city: addr.city ? 'Redacted' : null,
      state: null,
      postalCode: null,
      country: addr.country ?? 'XX',
      phone: null,
      email: null,
    });
  } catch {
    return json;
  }
}

/**
 * Erase a customer's personal data while preserving order integrity.
 *
 * @param {string} customerId
 */
export async function eraseCustomer(customerId) {
  const customer = await db.query.customer.findFirst({
    where: { id: customerId },
    columns: { id: true, erasedAt: true },
  });

  if (!customer) {
    throw Object.assign(new Error('Customer not found'), { code: 'NOT_FOUND' });
  }
  if (customer.erasedAt) {
    throw Object.assign(new Error('Customer already erased'), {
      code: 'ALREADY_ERASED',
    });
  }

  const anonymizedEmail = `erased-${customerId.slice(0, 8)}@${ANONYMIZED_EMAIL_DOMAIN}`;

  const orders = await db.query.order.findMany({
    where: { customerId },
    columns: {
      id: true,
      shippingAddressJson: true,
      billingAddressJson: true,
    },
  });

  await db.transaction(async (tx) => {
    await tx
      .delete(CustomerSession)
      .where(eq(CustomerSession.customerId, customerId));
    await tx
      .delete(CustomerAccount)
      .where(eq(CustomerAccount.customerId, customerId));
    await tx
      .delete(CustomerTwoFactor)
      .where(eq(CustomerTwoFactor.customerId, customerId));
    await tx.delete(Address).where(eq(Address.customerId, customerId));
    await tx
      .update(Cart)
      .set({ customerId: null })
      .where(eq(Cart.customerId, customerId));

    for (const order of orders) {
      await tx
        .update(Order)
        .set({
          email: anonymizedEmail,
          shippingAddressJson: anonymizeAddressJson(order.shippingAddressJson),
          billingAddressJson: anonymizeAddressJson(order.billingAddressJson),
        })
        .where(eq(Order.id, order.id));
    }

    await tx
      .update(Customer)
      .set({
        email: anonymizedEmail,
        name: null,
        phone: null,
        preferredLocale: null,
        consentJson: null,
        emailVerified: false,
        erasedAt: new Date(),
      })
      .where(eq(Customer.id, customerId));
  });

  return { customerId, anonymizedEmail };
}
