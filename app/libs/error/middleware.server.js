import logger from '#/utils/logger.server';
import { sendErrorAlert } from '#/libs/alerting/index.server';
import { buildHandleErrorAlert } from '#/libs/alerting/shared/index.server';

/**
 * Router middleware that turns an error thrown further down the chain into a
 * generic `500` response. The error is logged and sent to the alerting
 * provider; its message never reaches the client.
 *
 * @returns {import('remix/router').Middleware}
 */
export function errorMiddleware() {
  return async (context, next) => {
    try {
      return await next();
    } catch (error) {
      if (context.request.signal.aborted) throw error;
      const source = `${context.method} ${context.url.pathname}`;
      logger.error({ err: error, source }, 'Unhandled request error');
      sendErrorAlert(buildHandleErrorAlert(error, { source }));
      return new Response('Internal Server Error', {
        status: 500,
        headers: { 'Content-Type': 'text/plain; charset=utf-8' },
      });
    }
  };
}
