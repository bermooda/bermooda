// GET /api/admin/v1/api-keys/:id — get API key
// DELETE /api/admin/v1/api-keys/:id — revoke API key
// Requires admin-scoped API key.

import { createController } from 'remix/router';

import { createDomainErrorMapper } from '#/libs/api/admin/index.server.js';
import { getApiKey, revokeApiKey } from '#/core/api-keys/index.server.js';

import { routes } from '#/routes.js';

const mapApiKeyError = createDomainErrorMapper({
  notFound: ['NOT_FOUND'],
});

async function show({ params }) {
  try {
    const apiKey = await getApiKey(params.id);
    return Response.json({ apiKey });
  } catch (err) {
    return mapApiKeyError(err);
  }
}

async function destroy({ params }) {
  try {
    await revokeApiKey(params.id);
    return Response.json({ revoked: true });
  } catch (err) {
    return mapApiKeyError(err);
  }
}

export default createController(routes.api.admin.v1.apiKeys.$id, {
  actions: {
    show,
    destroy,
  },
});
