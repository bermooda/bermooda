// Adapts storefront page functions to React Router loaders and actions.
//
// Page functions in `#/core/storefront/*` return page data or a `Response`
// (a redirect, or an error such as 404), the shape a Remix handler returns.
// React Router renders a returned error `Response` as page data, so the
// React route modules pass results through `toReactRouterResult`, which
// throws error responses to the route's error boundary instead.
//
// Goes away with the React storefront (Remix v3 migration, Phase 4).

/**
 * @template T
 * @param {T | Response} result
 * @returns {T | Response} the result, unless it is an error response
 * @throws {Response} a `Response` with status 400 or above
 */
export function toReactRouterResult(result) {
  if (result instanceof Response && result.status >= 400) throw result;
  return result;
}

/**
 * Runs a page function that adds cookies to `headers` and returns its data
 * as `Response.json` with those headers (redirects and error responses are
 * passed through `toReactRouterResult`).
 *
 * @param {(args: { request: Request, params?: Record<string, string | undefined>, headers: Headers }) => Promise<unknown>} load
 * @param {{ request: Request, params?: Record<string, string | undefined> }} args
 * @returns {Promise<Response>}
 */
export async function toReactRouterJson(load, { request, params }) {
  const headers = new Headers();
  const result = toReactRouterResult(await load({ request, params, headers }));
  if (result instanceof Response) return result;
  return Response.json(result, { headers });
}
