// app/libs/body-limit.server.js
// Router middleware that caps the size of request bodies.

import { createMultiMatcher } from 'remix/route-pattern/match';

import {
  getSocketAddress,
  setSocketAddress,
} from '#/utils/request/index.server.js';

/** The error a request body stream fails with once it passes its limit. */
export class BodyTooLargeError extends Error {
  /** @param {number} limit the limit in bytes */
  constructor(limit) {
    super(`Request body exceeds ${limit} bytes`);
    this.name = 'BodyTooLargeError';
    this.limit = limit;
  }
}

/**
 * Caps request bodies at `maxSize` bytes, or at the size given for the route
 * a request matches. A request that declares a larger `Content-Length` is
 * rejected before any handler runs. Any other body is counted as handlers
 * read it (`formData()`, `json()`, `text()`, …): past the limit, the read
 * fails with a `BodyTooLargeError`, and whatever the handler then returns or
 * throws is replaced by `onReject`'s response. Bodies nobody reads are never
 * read. To count them, `context.request` becomes a copy of the request (same
 * URL, headers and signal, and the client address `getSocketAddress` knows).
 *
 * @param {object} options
 * @param {number} options.maxSize limit in bytes for every request body
 * @param {Array<[{ method: string, pattern: unknown }, number]>} [options.routes]
 *   route map leaves with their own limit (method and pattern must match)
 * @param {(context: import('remix/router').RequestContext, limit: number) => Response} options.onReject
 *   the response to an oversized request
 * @returns {import('remix/router').Middleware}
 */
export function bodyLimit({ maxSize, routes = [], onReject }) {
  /** @type {import('remix/route-pattern/match').MultiMatcher<{ method: string, limit: number }>} */
  const matcher = createMultiMatcher();
  for (const [route, limit] of routes) {
    matcher.add(
      /** @type {import('remix/route-pattern').RoutePattern} */ (route.pattern),
      { method: route.method, limit }
    );
  }

  return async (context, next) => {
    const { request } = context;
    if (!request.body) return next();

    const limit =
      matcher
        .matchAll(context.url)
        .find(({ data }) => data.method === context.method)?.data.limit ??
      maxSize;

    if (Number(request.headers.get('Content-Length')) > limit) {
      return onReject(context, limit);
    }

    let received = 0;
    let exceeded = false;
    const body = request.body.pipeThrough(
      new TransformStream({
        transform(chunk, controller) {
          received += chunk.byteLength;
          if (received > limit) {
            exceeded = true;
            controller.error(new BodyTooLargeError(limit));
          } else {
            controller.enqueue(chunk);
          }
        },
      })
    );
    context.request = new Request(request, {
      body,
      // @ts-expect-error `duplex` is required for a stream body (Node).
      duplex: 'half',
    });
    // The client address server.js recorded for the request it created.
    const address = getSocketAddress(request);
    if (address) setSocketAddress(context.request, address);

    try {
      const response = await next();
      return exceeded ? onReject(context, limit) : response;
    } catch (error) {
      if (exceeded) return onReject(context, limit);
      throw error;
    }
  };
}
