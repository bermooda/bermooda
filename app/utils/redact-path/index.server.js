// app/utils/redact-path/index.server.js
// Request paths for logs and alerts, without the secrets some URLs carry.

const REDACTED = '[REDACTED]';

/**
 * Query parameters that grant something to whoever holds them: password reset
 * and verification tokens, order confirmation keys, OAuth codes and Stripe
 * client secrets on return URLs.
 */
const SECRET_PARAM = /([?&](?:token|key|code|state|[^=&\s]*secret)=)[^&\s]+/gi;

/** Path segments that do: cart tokens and Better Auth's password reset links. */
const SECRET_SEGMENT = /(\/(?:api\/v1\/cart|reset-password)\/)[^/?\s]+/g;

/**
 * @param {string} text - a path with or without a query, or a log line with one
 * @returns {string}
 */
export function redactPath(text) {
  return text
    .replace(SECRET_PARAM, `$1${REDACTED}`)
    .replace(SECRET_SEGMENT, `$1${REDACTED}`);
}
