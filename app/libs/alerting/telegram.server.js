import { createTelegramNotifier } from '#/libs/telegram.server.js';

/**
 * Built-in Telegram alert provider adapter.
 *
 * @returns {import('#/libs/alerting-types.server.js').AlertProvider}
 */
export function createTelegramAlertProvider() {
  return {
    id: 'telegram',
    name: 'Telegram',
    async sendError(errorData, options = {}) {
      const notifier = createTelegramNotifier();

      if (!notifier) {
        return false;
      }

      return notifier.sendError(errorData, options);
    },
    async sendMessage(message, options = {}) {
      const notifier = createTelegramNotifier();

      if (!notifier) {
        return false;
      }

      return notifier.sendNotification(message, options);
    },
  };
}
