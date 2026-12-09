import logger from '#/utils/logger.server.js';
import { sendErrorAlert, SEVERITY } from '#/libs/alerting/index.server.js';
import { buildHandleErrorAlert } from '#/libs/alerting/shared/index.server.js';
import { publicError } from '#/libs/db/errors/index.server.js';

const DATA_WITH_STATUS = Symbol('dataWithStatus');

/**
 * Action data with the HTTP status to render it with: what `handleError`
 * returns. Read `.data` and `.init.status`.
 *
 * @template T
 * @param {T} data
 * @param {number} status
 * @returns {{ data: T, init: { status: number } }}
 */
export function dataWithStatus(data, status) {
  return { [DATA_WITH_STATUS]: true, data, init: { status } };
}

/**
 * Whether `value` came from `dataWithStatus` (or `handleError`).
 *
 * @param {unknown} value
 * @returns {value is { data: unknown, init: { status: number } }}
 */
export function isDataWithStatus(value) {
  return (
    value != null && typeof value === 'object' && DATA_WITH_STATUS in value
  );
}

/**
 * Handle error: logs it, sends an alert and returns `dataWithStatus({ error,
 * success: false }, status)`.
 *
 * @param {Error|unknown} error - The error to handle
 * @param {Object} [options] - Options
 * @param {string} [options.message] - The error message
 * @param {string} [options.source] - The source of the error
 * @param {string} [options.severity] - The severity of the error
 * @param {Object} [options.metadata] - Additional metadata about the error
 * @param {string} [options.userMessage] - The user-friendly message to display
 * @param {number} [options.status] - The HTTP status code to return
 */
export const handleError = (
  error,
  { message, source, severity, metadata, userMessage, status } = {}
) => {
  const resolvedMessage =
    message ||
    (error instanceof Error ? error.message : undefined) ||
    'Something went wrong';

  logger.error(error, resolvedMessage);

  sendErrorAlert(
    buildHandleErrorAlert(error, {
      message: resolvedMessage,
      source,
      severity,
      metadata,
    })
  );

  return dataWithStatus(
    {
      error:
        userMessage ||
        message ||
        (error instanceof Error ? publicError(error).message : undefined) ||
        'Something went wrong',
      success: false,
    },
    status || 400
  );
};

export { SEVERITY };
