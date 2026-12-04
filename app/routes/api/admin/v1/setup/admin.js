// POST /api/admin/v1/setup/admin — create first admin when onboarding is open
// No API key required. Same gate as the Admin UI onboarding form, plus
// SETUP_TOKEN (X-Setup-Token or Authorization Bearer) when it is configured.

import { createController } from 'remix/router';

import {
  jsonUnexpectedError,
  parseJsonBody,
  requireMethod,
} from '#/libs/api/admin/index.server';
import { rateLimitMiddleware } from '#/libs/rate-limit.server';
import {
  checkSetupToken,
  createSetupAdmin,
  mapSetupAdminError,
  parseSetupAdminInput,
} from '#/core/setup/index.server';

import { routes } from '#/routes';

async function action({ request }) {
  const methodError = requireMethod(request, 'POST');
  if (methodError) return methodError;

  const tokenError = checkSetupToken(request, { optional: true });
  if (tokenError) {
    return Response.json(tokenError.body, { status: tokenError.status });
  }

  const parsed = await parseJsonBody(request, {
    invalidMessage: 'Invalid JSON',
  });
  if (parsed.error) return parsed.error;

  const fields = parseSetupAdminInput(parsed.body);

  try {
    const result = await createSetupAdmin(parsed.body);
    return Response.json(result, { status: 201 });
  } catch (err) {
    const mapped = mapSetupAdminError(err, fields);
    if (mapped) {
      return Response.json(mapped.body, { status: mapped.status });
    }
    return jsonUnexpectedError(err, { source: 'api/admin/v1/setup/admin' });
  }
}

export default createController(routes.api.admin.v1.setup.admin, {
  middleware: [rateLimitMiddleware('setup')],
  actions: {
    action,
  },
});
