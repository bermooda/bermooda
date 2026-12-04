import { createController } from 'remix/router';

import { parseJsonBody, requireMethod } from '#/libs/api/admin/index.server';
import {
  getLoyaltyConfig,
  parseLoyaltySettingsInput,
  updateLoyaltySettings,
} from '#/core/loyalty/index.server';

import { routes } from '#/routes';

async function index() {
  const config = await getLoyaltyConfig();
  return Response.json({ config });
}

async function update({ request }) {
  const methodError = requireMethod(request, 'PATCH');
  if (methodError) return methodError;

  const parsed = await parseJsonBody(request, {
    invalidMessage: 'Invalid JSON',
  });
  if (parsed.error) return parsed.error;
  const body = parsed.body;

  const settings = parseLoyaltySettingsInput(body);
  if (Object.keys(settings).length === 0) {
    return Response.json(
      { error: 'No valid settings provided' },
      { status: 400 }
    );
  }

  await updateLoyaltySettings(settings);
  const config = await getLoyaltyConfig();
  return Response.json({ config });
}

export default createController(routes.api.admin.v1.loyalty, {
  actions: {
    index,
    update,
  },
});
