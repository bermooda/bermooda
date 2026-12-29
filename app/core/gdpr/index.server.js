// app/core/gdpr/index.server.js
// Consent and cookie helpers, and the entry point for a customer's data export
// (export.server.js) and erasure (erase.server.js).

import { eq } from 'drizzle-orm';

import db from '#/libs/db/index.server.js';
import { Customer } from '#/libs/db/schema/index.server.js';
import { DEFAULT_CONSENT, parseConsent } from '#/core/gdpr/consent.server.js';

export { DEFAULT_CONSENT, parseConsent };
export { eraseCustomer } from '#/core/gdpr/erase.server.js';
export { exportCustomerData } from '#/core/gdpr/export.server.js';

// ---------------------------------------------------------------------------
// Consent parsing
// ---------------------------------------------------------------------------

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
