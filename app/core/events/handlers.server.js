// app/core/events/handlers.server.js
// In-process handler registry and dispatch (used by the domain_event job).

import logger from '#/utils/logger.server.js';
import { sendErrorAlert } from '#/libs/alerting/index.server.js';
import { buildHandleErrorAlert } from '#/libs/alerting/shared/index.server.js';

/** @type {Map<string, Function[]>} */
const handlers = new Map();

/**
 * Register a handler for a named event.
 * Handlers are called in registration order for start/scheduling;
 * parallel dispatch does not guarantee completion order.
 *
 * @param {string} event - The event name (e.g. 'order.created')
 * @param {Function} handler - Async or sync handler receiving the payload
 */
export function on(event, handler) {
  const existing = handlers.get(event);
  if (!existing) {
    handlers.set(event, [handler]);
    return;
  }
  existing.push(handler);
}

/**
 * Removes a previously registered handler for an event.
 * @param {string} event
 * @param {Function} handler - Must be the same function reference passed to `on`.
 */
export function off(event, handler) {
  const existing = handlers.get(event);
  if (!existing) return;
  const updated = existing.filter((h) => h !== handler);
  if (updated.length === 0) {
    handlers.delete(event);
  } else {
    handlers.set(event, updated);
  }
}

/**
 * How long a dispatch waits for one handler. The queue runs its jobs in
 * batches, so a handler that never settles would hold up every other job.
 */
export const HANDLER_TIMEOUT_MS = 30_000;

/**
 * Log a handler failure and alert about it. Not the payload: it may hold a
 * customer's data.
 *
 * @param {string} event
 * @param {unknown} err
 * @param {string} message
 */
function reportHandlerFailure(event, err, message) {
  logger.error({ err, event }, message);
  void sendErrorAlert(
    buildHandleErrorAlert(err, {
      message,
      source: 'core/events/handlers.server dispatchHandlers',
      metadata: { event },
    })
  );
}

/**
 * @param {string} event
 * @param {Function} handler
 * @param {unknown} payload
 * @param {number} timeoutMs
 * @returns {Promise<void>} never rejects
 */
function runHandler(event, handler, payload, timeoutMs) {
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      reportHandlerFailure(
        event,
        new Error(`Event handler still running after ${timeoutMs} ms`),
        `Event handler timeout for "${event}" — no longer waiting for it`
      );
      resolve();
    }, timeoutMs);

    Promise.resolve()
      .then(() => handler(payload))
      .catch((err) => {
        reportHandlerFailure(
          event,
          err,
          `Event handler error for "${event}" — continuing dispatch`
        );
      })
      .finally(() => {
        clearTimeout(timer);
        resolve();
      });
  });
}

/**
 * Run post-hook handlers for an event, in parallel.
 *
 * The promise resolves when every handler has settled or used up its time. It
 * never rejects: a failing handler is logged and alerted on, and the others
 * still run. The queue must not retry the event, since that would repeat the
 * handlers that succeeded (emails, inventory, loyalty points).
 *
 * @param {string} event
 * @param {unknown} payload
 * @param {{ timeoutMs?: number }} [options]
 * @returns {Promise<void>}
 */
export async function dispatchHandlers(
  event,
  payload,
  { timeoutMs = HANDLER_TIMEOUT_MS } = {}
) {
  await Promise.all(
    getHandlers(event).map((handler) =>
      runHandler(event, handler, payload, timeoutMs)
    )
  );
}

/**
 * Look up registered handlers for an event (before-hooks / tests).
 *
 * @param {string} event
 * @returns {Function[]}
 */
export function getHandlers(event) {
  return handlers.get(event) ?? [];
}

// Exported for introspection / testing only.
export { handlers as _handlers };
