import logger from '#/utils/logger.server.js';
import { redactPath } from '#/utils/redact-path/index.server.js';
import { sendErrorAlert } from '#/libs/alerting/index.server.js';
import { buildHandleErrorAlert } from '#/libs/alerting/shared/index.server.js';

/**
 * Router middleware that turns an error thrown further down the chain into a
 * generic `500` response. The error is logged and sent to the alerting
 * provider; its message never reaches the client (outside development, if
 * `renderHtml` shows it).
 *
 * @param {object} [options]
 * @param {(context: import('remix/router').RequestContext, error: unknown) => Promise<Response>} [options.renderHtml]
 *   Renders the error page for requests that accept HTML. Without it, or if
 *   it fails, the response is plain text.
 * @returns {import('remix/router').Middleware}
 */
export function errorMiddleware({ renderHtml } = {}) {
  return async (context, next) => {
    try {
      return await next();
    } catch (error) {
      if (context.request.signal.aborted) throw error;
      const source = `${context.method} ${redactPath(context.url.pathname)}`;
      logger.error({ err: error, source }, 'Unhandled request error');
      sendErrorAlert(buildHandleErrorAlert(error, { source }));
      if (renderHtml && acceptsHtml(context.request)) {
        try {
          return await renderHtml(context, error);
        } catch (renderError) {
          logger.error({ err: renderError, source }, 'Error page failed');
        }
      }
      return new Response('Internal Server Error', {
        status: 500,
        headers: { 'Content-Type': 'text/plain; charset=utf-8' },
      });
    }
  };
}

/**
 * Whether the client asked for HTML (a browser navigation), not JSON or `*\/*`.
 *
 * @param {Request} request
 */
function acceptsHtml(request) {
  return (request.headers.get('accept') ?? '').includes('text/html');
}
