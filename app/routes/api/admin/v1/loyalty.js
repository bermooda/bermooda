import { createController } from 'remix/router';

import { parseJsonBody } from '#/libs/api/admin/index.server.js';
import {
  getLoyaltyConfig,
  parseLoyaltySettingsInput,
  updateLoyaltySettings,
} from '#/core/loyalty/index.server.js';

import { routes } from '#/routes.js';

async function index() {
  const config = await getLoyaltyConfig();
  return Response.json({ config });
}

async function update({ request }) {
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
