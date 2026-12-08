// Better Auth calls of the admin sign-in and password pages
// (app/routes/admin/*.js), made on the server so the forms work without
// JavaScript.

import { redirect } from 'remix/response/redirect';

/**
 * Calls an endpoint of the admin Better Auth instance as a `Response`.
 *
 * @param {(args: { body: object, headers: Headers, asResponse: true }) => Promise<Response>} endpoint
 * @param {Request} request
 * @param {object} body
 * @returns {Promise<{ response: Response, body: any, error: string | null }>}
 *   `body` is the parsed JSON (or null); `error` the endpoint's message
 *   when it failed
 */
export async function callAdminAuth(endpoint, request, body) {
  const response = await endpoint({
    body,
    headers: request.headers,
    asResponse: true,
  });
  const payload = await response
    .clone()
    .json()
    .catch(() => null);
  if (response.ok) return { response, body: payload, error: null };
  return {
    response,
    body: payload,
    error:
      typeof payload?.message === 'string' && payload.message
        ? payload.message
        : `Request failed (${response.status})`,
  };
}

/**
 * A redirect that carries the cookies Better Auth set.
 *
 * @param {string} location
 * @param {Response} authResponse
 */
export function redirectWithCookies(location, authResponse) {
  const response = redirect(location, 302);
  for (const cookie of authResponse.headers.getSetCookie()) {
    response.headers.append('Set-Cookie', cookie);
  }
  return response;
}
