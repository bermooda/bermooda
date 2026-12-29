// POST /api/v1/checkout/:id/update — persist checkout session fields

import { createController } from 'remix/router';

import {
  jsonDomainError,
  parseJsonBody,
} from '#/libs/api/public/index.server.js';
import { updateCheckoutSessionFromApi } from '#/core/checkout/index.server.js';

import { routes } from '#/routes.js';

async function action({ request, params }) {
  const parsed = await parseJsonBody(request);
  if (parsed.error) return parsed.error;

  try {
    const session = await updateCheckoutSessionFromApi(
      request,
      params.id,
      parsed.body
    );
    return Response.json({ session });
  } catch (err) {
    return jsonDomainError(err);
  }
}

export default createController(routes.api.v1.checkout.$id.update, {
  actions: {
    action,
  },
});
