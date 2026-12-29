// app/core/gdpr/consent.server.js
// The consent flags stored on a customer.

export const DEFAULT_CONSENT = {
  necessary: true,
  analytics: false,
  marketing: false,
  updatedAt: null,
};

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
