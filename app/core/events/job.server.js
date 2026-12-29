// app/core/events/job.server.js
// LiteQuu worker for durable domain-event post-hook dispatch.
// Callers import queueEmit from this module (not from index.server).

import logger from '#/utils/logger.server.js';
import { defineQueueJob } from '#/libs/queue.server.js';
import { dispatchHandlers } from '#/core/events/handlers.server.js';

const domainEventJob = defineQueueJob('domain_event', {
  /**
   * @param {unknown} taskData
   * @returns {Promise<void>}
   */
  process: async (taskData) => {
    if (!taskData || typeof taskData !== 'object') {
      logger.warn(
        { taskData },
        'domain_event job missing event name; skipping'
      );
      return;
    }

    const { event, payload } =
      /** @type {{ event?: unknown, payload?: unknown }} */ (taskData);
    if (!event || typeof event !== 'string') {
      logger.warn(
        { taskData },
        'domain_event job missing event name; skipping'
      );
      return;
    }
    await dispatchHandlers(event, payload);
  },
  onFailed: {
    message: 'Domain event job failed',
    source: 'core/events/job.server domainEventJob',
  },
});

/**
 * Queue a domain event for async post-hook dispatch.
 *
 * @param {string} event
 * @param {unknown} payload
 * @returns {void}
 */
export function queueEmit(event, payload) {
  logger.info({ event }, 'Queueing domain event');
  domainEventJob.add({ event, payload });
}
