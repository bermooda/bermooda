// Shared helpers for admin HTML route modules (/admin/*).

import logger from '#/utils/logger.server.js';
import { sendErrorAlert } from '#/libs/alerting/index.server.js';
import { buildHandleErrorAlert } from '#/libs/alerting/shared/index.server.js';
import {
  DB_UNIQUE_VIOLATION,
  databaseErrorCode,
  publicError,
} from '#/libs/db/errors/index.server.js';
import { parseListPagination } from '#/libs/db/pagination/index.server.js';
import { handleError } from '#/libs/error/index.server.js';

/**
 * Parse page/limit from admin list query params.
 *
 * @param {URLSearchParams} searchParams
 * @param {{ limit?: number, max?: number }} [defaults]
 * @returns {{ page: number, limit: number }}
 */
export function parseAdminUiPagination(searchParams, defaults = {}) {
  return parseListPagination(searchParams, defaults);
}

/**
 * Parse common admin list/search query params.
 *
 * @param {URLSearchParams} searchParams
 * @param {{ limit?: number, max?: number }} [defaults]
 * @returns {{ page: number, limit: number, q: string, status?: string }}
 */
export function parseAdminSearchParams(searchParams, defaults = {}) {
  const { page, limit } = parseAdminUiPagination(searchParams, defaults);
  const q = searchParams.get('q')?.trim() ?? '';
  const status = searchParams.get('status')?.trim() || undefined;

  return { page, limit, q, status };
}

/**
 * Map a domain error to an admin action payload.
 *
 * @param {Error & { code?: string }} err
 * @param {{
 *   source: string,
 *   knownCodes?: Record<string, object>,
 *   userMessage?: string,
 *   shape?: 'ok' | 'error',
 *   intent?: string,
 * }} opts
 * @returns {object}
 */
export function handleAdminActionError(
  err,
  { source, knownCodes = {}, userMessage, shape = 'ok', intent } = {}
) {
  if (err instanceof Response) {
    throw err;
  }

  const dbCode = databaseErrorCode(err);
  for (const [code, payload] of Object.entries(knownCodes)) {
    if (err?.code === code || err?.message === code || dbCode === code) {
      return intent !== undefined ? { ...payload, intent } : payload;
    }
  }

  if (dbCode === DB_UNIQUE_VIOLATION) {
    const duplicate =
      shape === 'error'
        ? { error: 'A record with that value already exists.' }
        : { ok: false, error: 'A record with that value already exists.' };
    return intent !== undefined ? { ...duplicate, intent } : duplicate;
  }

  const resolvedMessage =
    userMessage ||
    (err instanceof Error ? publicError(err).message : undefined) ||
    'Something went wrong';

  logger.error(err, resolvedMessage);
  sendErrorAlert(
    buildHandleErrorAlert(err, {
      message: resolvedMessage,
      source,
    })
  );

  if (shape === 'error') {
    return { error: resolvedMessage };
  }

  return {
    ok: false,
    error: resolvedMessage,
    ...(intent !== undefined ? { intent } : {}),
  };
}

/** Codes of domain errors (`PLAN_NAME_REQUIRED`), whose messages are for users. */
const DOMAIN_ERROR_CODE = /^[A-Z][A-Z0-9_]*$/;
/** Codes from the database layer, Node, undici and SQLite: their messages stay internal. */
const SYSTEM_ERROR_CODE = /^(DB_\w+|E[A-Z]+|ERR_\w+|UND_ERR_\w+|SQLITE_\w+)$/;

/**
 * Whether an error is a domain error, whose message is for users: it has an
 * UPPER_SNAKE `code` that is not a database, Node, undici or SQLite code.
 *
 * @param {unknown} err
 * @returns {boolean}
 */
export function isDomainError(err) {
  const code = /** @type {{ code?: unknown }} */ (err)?.code;
  return (
    typeof code === 'string' &&
    DOMAIN_ERROR_CODE.test(code) &&
    !SYSTEM_ERROR_CODE.test(code)
  );
}

/**
 * The message an admin form shows for a failed save: a domain error's own
 * message (errors with a `code` such as `PLAN_NAME_REQUIRED`), the duplicate
 * message for a unique index (`DB_UNIQUE_VIOLATION`), otherwise `message`
 * after the error is logged and alerted (`handleError`): Node and database
 * errors never reach the page.
 *
 * @param {unknown} err
 * @param {{ message: string, source: string, metadata?: Record<string, unknown> }} opts
 * @returns {string}
 */
export function adminFormErrorMessage(err, { message, source, metadata }) {
  if (databaseErrorCode(err) === DB_UNIQUE_VIOLATION) {
    return 'A record with that value already exists.';
  }
  if (isDomainError(err)) return /** @type {Error} */ (err).message;
  return handleError(err, { message, source, metadata, userMessage: message })
    .data.error;
}
