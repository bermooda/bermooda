// app/libs/security-headers.server.js
// Router middleware that adds response headers, such as the security headers.

/**
 * Adds the headers `getHeaders` returns for a request to its response, except
 * the ones the response already has: a handler's own value wins. Responses
 * with immutable headers (`Response.redirect()`, `fetch()`) are copied.
 *
 * @param {(context: import('remix/router').RequestContext) => Record<string, string>} getHeaders
 * @returns {import('remix/router').Middleware}
 */
export function responseHeaders(getHeaders) {
  return async (context, next) => {
    const headers = getHeaders(context);
    const response = await next();
    return withHeaders(response, headers);
  };
}

/**
 * `response` with the `headers` it lacks.
 *
 * @param {Response} response
 * @param {Record<string, string>} headers
 * @returns {Response}
 */
export function withHeaders(response, headers) {
  const missing = Object.entries(headers).filter(
    ([name]) => !response.headers.has(name)
  );
  if (missing.length === 0) return response;

  let target = response;
  try {
    target.headers.set(...missing[0]);
  } catch {
    // Immutable headers: the first `set` threw before changing anything.
    target = new Response(response.body, response);
    target.headers.set(...missing[0]);
  }
  for (const [name, value] of missing.slice(1)) target.headers.set(name, value);
  return target;
}
