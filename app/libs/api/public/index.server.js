// Shared helpers for unauthenticated public REST API routes (/api/v1/*).

import { publicError } from '#/libs/db/errors/index.server.js';

/**
 * Parse a JSON request body.
 *
 * @param {Request} request
 * @param {{ defaultValue?: object, invalidMessage?: string }} [opts]
 * @returns {Promise<{ body: object } | { error: Response }>}
 */
export async function parseJsonBody(
  request,
  { defaultValue = null, invalidMessage = 'Invalid JSON body' } = {}
) {
  try {
    const body = await request.json();
    return { body: body ?? defaultValue ?? {} };
  } catch {
    if (defaultValue !== null) {
      return { body: defaultValue };
    }
    return { error: Response.json({ error: invalidMessage }, { status: 400 }) };
  }
}

/**
 * Map a domain error to a JSON response.
 *
 * @param {Error & { code?: string, status?: number }} err
 * @param {{ defaultStatus?: number }} [opts]
 * @returns {Response}
 */
export function jsonDomainError(err, { defaultStatus = 422 } = {}) {
  const { message, code } = publicError(err);
  return Response.json(
    { error: message, code },
    { status: err.status ?? defaultStatus }
  );
}

/**
 * @returns {Response}
 */
export function cartNotFoundResponse() {
  return Response.json({ error: 'Cart not found' }, { status: 404 });
}
