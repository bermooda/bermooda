// app/entry.server.jsx
// React Router server entry point (legacy: the React Router app is the
// fallback of the Remix server in server.js, which also runs bootstrap).

import { PassThrough } from 'node:stream';

import { createReadableStreamFromReadable } from '@react-router/node';
import { renderToPipeableStream } from 'react-dom/server';
import { ServerRouter } from 'react-router';

import logger from '#/utils/logger.server';

const ABORT_DELAY = 5000;

/**
 * Renders the matched routes to HTML. Waits for the whole document
 * (`onAllReady`) for every client: no route streams Suspense boundaries, so
 * this is what browsers got already, and errors still set the status code.
 *
 * @param {Request} request
 * @param {number} responseStatusCode
 * @param {Headers} responseHeaders
 * @param {import('react-router').EntryContext} routerContext
 * @returns {Promise<Response>}
 */
export default function handleRequest(
  request,
  responseStatusCode,
  responseHeaders,
  routerContext
) {
  return new Promise((resolve, reject) => {
    let shellRendered = false;

    const { pipe, abort } = renderToPipeableStream(
      <ServerRouter context={routerContext} url={request.url} />,
      {
        onAllReady() {
          shellRendered = true;
          const body = new PassThrough();
          const stream = createReadableStreamFromReadable(body);
          responseHeaders.set('Content-Type', 'text/html');
          resolve(
            new Response(stream, {
              headers: responseHeaders,
              status: responseStatusCode,
            })
          );
          pipe(body);
        },
        onShellError(error) {
          reject(error);
        },
        onError(error) {
          responseStatusCode = 500;
          if (shellRendered) {
            logger.error({ err: error, url: request.url }, 'Render error');
          }
        },
      }
    );

    setTimeout(abort, ABORT_DELAY);
  });
}
