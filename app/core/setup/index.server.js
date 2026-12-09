// app/core/setup/index.server.js
// Machine-friendly shop bootstrap: status, first admin, first API key.
// Complements UI onboarding and CLI seed — used by agents and post-install tooling.

import { createHash, timingSafeEqual } from 'crypto';

import { eq } from 'drizzle-orm';

import logger from '#/utils/logger.server.js';
import db from '#/libs/db/index.server.js';
import { User } from '#/libs/db/schema/index.server.js';
import {
  createFirstAdmin,
  isOnboardingAvailable,
  mapOnboardingActionError,
  validateOnboardingInput,
} from '#/core/admin-onboarding/index.server.js';
import { createApiKey, listApiKeys } from '#/core/api-keys/index.server.js';
import { SETTING_KEYS } from '#/core/settings/keys.js';

export const SETUP_TOKEN_ENV = 'SETUP_TOKEN';
export const BOOTSTRAP_API_KEY_LABEL = 'bootstrap';

/**
 * @typedef {{
 *   onboardingAvailable: boolean,
 *   adminExists: boolean,
 *   adminSetupComplete: boolean,
 *   apiKeyCount: number,
 *   bootstrapApiKeyAvailable: boolean,
 *   setupTokenConfigured: boolean,
 * }} SetupStatus
 */

/**
 * @returns {string}
 */
function readConfiguredSetupToken() {
  return process.env[SETUP_TOKEN_ENV]?.trim() ?? '';
}

/**
 * @param {string} value
 * @returns {Buffer}
 */
function sha256(value) {
  return createHash('sha256').update(value).digest();
}

/**
 * Constant-time compare of two strings (empty never matches).
 * Compares SHA-256 digests so the token length is not leaked via timing.
 *
 * @param {string} provided
 * @param {string} expected
 * @returns {boolean}
 */
export function setupTokensMatch(provided, expected) {
  if (!provided || !expected) return false;
  return timingSafeEqual(sha256(provided), sha256(expected));
}

/**
 * Extract a setup token from Authorization Bearer or X-Setup-Token.
 *
 * @param {Request} request
 * @returns {string}
 */
export function extractSetupToken(request) {
  const headerToken = request.headers.get('X-Setup-Token')?.trim() ?? '';
  if (headerToken) return headerToken;

  const auth = request.headers.get('Authorization') ?? '';
  const match = /^bearer\s+(.+)$/i.exec(auth.trim());
  return match ? match[1].trim() : '';
}

/**
 * Enforce the SETUP_TOKEN gate for an unauthenticated setup request.
 *
 * - SETUP_TOKEN set: the request must present it.
 * - SETUP_TOKEN unset: `optional` routes pass (first-admin onboarding, same as
 *   the Admin UI); other routes are refused (CLI seed remains the trusted path).
 *
 * @param {Request} request
 * @param {{ optional?: boolean }} [options]
 * @returns {{ status: number, body: { error: string, code: string } } | null}
 *   null when authorized, otherwise the 401 payload.
 */
export function checkSetupToken(request, { optional = false } = {}) {
  const expected = readConfiguredSetupToken();
  if (!expected && optional) return null;
  if (expected && setupTokensMatch(extractSetupToken(request), expected)) {
    return null;
  }

  return {
    status: 401,
    body: {
      error: expected
        ? 'A valid SETUP_TOKEN is required (X-Setup-Token or Authorization: Bearer).'
        : 'SETUP_TOKEN is not configured on the server. Use the CLI (seed/bootstrap) instead.',
      code: 'SETUP_TOKEN_REQUIRED',
    },
  };
}

/**
 * Token check for `POST /api/admin/v1/setup/admin`. Without a configured
 * SETUP_TOKEN the route is open only while onboarding is available (no admin
 * yet), like the Admin UI onboarding form; after that it needs the token.
 *
 * @param {Request} request
 * @returns {Promise<{ status: number, body: object } | null>}
 */
export async function checkSetupAdminToken(request) {
  return checkSetupToken(request, { optional: await isOnboardingAvailable() });
}

/**
 * Snapshot of bootstrap readiness for agents and CLI.
 *
 * @returns {Promise<SetupStatus>}
 */
export async function getSetupStatus() {
  const [onboardingAvailable, adminCount, apiKeyList, setupFlag] =
    await Promise.all([
      isOnboardingAvailable(),
      db.$count(User, eq(User.role, 'admin')),
      listApiKeys({ page: 1, limit: 1 }),
      db.query.setting.findFirst({
        where: { key: SETTING_KEYS.ADMIN_SETUP_COMPLETE },
      }),
    ]);

  const apiKeyCount = apiKeyList.total;
  const setupTokenConfigured = Boolean(readConfiguredSetupToken());

  return {
    onboardingAvailable,
    adminExists: adminCount > 0,
    adminSetupComplete: Boolean(setupFlag),
    apiKeyCount,
    bootstrapApiKeyAvailable: apiKeyCount === 0,
    setupTokenConfigured,
  };
}

/**
 * Parse JSON body for first-admin creation.
 *
 * @param {object} body
 * @returns {{ name: string, email: string, password: string, confirmPassword: string }}
 */
export function parseSetupAdminInput(body = {}) {
  const password = String(body.password ?? '');
  const confirmPassword =
    body.confirmPassword !== undefined && body.confirmPassword !== null
      ? String(body.confirmPassword)
      : password;

  return {
    name: String(body.name ?? ''),
    email: String(body.email ?? ''),
    password,
    confirmPassword,
  };
}

/**
 * Create the first admin when onboarding is still available.
 *
 * @param {object} body
 * @returns {Promise<{ admin: { id: string, email: string, name: string, role: string } }>}
 */
export async function createSetupAdmin(body) {
  const input = parseSetupAdminInput(body);
  const user = await createFirstAdmin(input);

  logger.info({ userId: user.id }, 'Setup: first admin created via API');

  return {
    admin: {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
    },
  };
}

/**
 * Map createSetupAdmin failures to HTTP payloads.
 *
 * @param {Error & { code?: string, errors?: Record<string, string> }} error
 * @param {{ name?: string, email?: string }} fields
 * @returns {{ status: number, body: object } | null}
 */
export function mapSetupAdminError(error, fields) {
  return mapOnboardingActionError(error, {
    name: fields.name ?? '',
    email: fields.email ?? '',
  });
}

/**
 * Create the first bootstrap API key when none exist.
 * Requires a valid SETUP_TOKEN (or call createBootstrapApiKeyTrusted from CLI).
 *
 * @param {{ label?: string, scopes?: string[], expiresAt?: string|Date|null }} [params]
 * @returns {Promise<{ key: string, apiKey: object }>}
 */
export async function createBootstrapApiKey(params = {}) {
  const status = await getSetupStatus();
  if (!status.bootstrapApiKeyAvailable) {
    throw Object.assign(
      new Error(
        'Bootstrap API key already created. Use an existing admin key.'
      ),
      { code: 'BOOTSTRAP_KEY_EXISTS', status: 409 }
    );
  }

  if (!status.adminExists && !status.onboardingAvailable) {
    throw Object.assign(
      new Error(
        'No admin user exists. Create the first admin before an API key.'
      ),
      { code: 'ADMIN_REQUIRED', status: 422 }
    );
  }

  // Prefer creating a key only after an admin exists; allow during open onboarding
  // only when an admin was already seeded without the setup flag.
  if (!status.adminExists) {
    throw Object.assign(
      new Error(
        'Create the first admin before requesting a bootstrap API key.'
      ),
      { code: 'ADMIN_REQUIRED', status: 422 }
    );
  }

  return createBootstrapApiKeyTrusted(params);
}

/**
 * Trusted bootstrap key creation (CLI / seed). Skips SETUP_TOKEN checks.
 * Still refuses when any API key already exists.
 *
 * @param {{ label?: string, scopes?: string[], expiresAt?: string|Date|null }} [params]
 * @returns {Promise<{ key: string, apiKey: object }>}
 */
export async function createBootstrapApiKeyTrusted(params = {}) {
  const { total } = await listApiKeys({ page: 1, limit: 1 });
  if (total > 0) {
    throw Object.assign(
      new Error(
        'Bootstrap API key already created. Use an existing admin key.'
      ),
      { code: 'BOOTSTRAP_KEY_EXISTS', status: 409 }
    );
  }

  const label = params.label?.toString().trim() || BOOTSTRAP_API_KEY_LABEL;
  const { key, record } = await createApiKey({
    label,
    scopes: params.scopes ?? ['admin'],
    expiresAt: params.expiresAt,
  });

  logger.info({ id: record.id, label }, 'Setup: bootstrap API key created');
  return { key, apiKey: record };
}

/**
 * Validate input without creating (for dry checks).
 *
 * @param {object} body
 * @returns {Record<string, string>|null}
 */
export function validateSetupAdminInput(body) {
  return validateOnboardingInput(parseSetupAdminInput(body));
}
