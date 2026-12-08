// GET /api/admin/v1/menus/:handle — get menu
// PUT /api/admin/v1/menus/:handle — upsert menu
// Requires admin-scoped API key.

import { createController } from 'remix/router';

import {
  createDomainErrorMapper,
  parseJsonBody,
} from '#/libs/api/admin/index.server.js';
import {
  getMenuForAdmin,
  getMenuOrThrow,
  serializeMenu,
  upsertMenu,
} from '#/core/content/index.server.js';

import { routes } from '#/routes.js';

const mapMenuError = createDomainErrorMapper({
  notFound: ['NOT_FOUND'],
});

async function show({ params }) {
  const menu = await getMenuForAdmin(params.handle);
  if (!menu) {
    return Response.json(
      { error: 'Menu not found.', code: 'NOT_FOUND' },
      { status: 404 }
    );
  }

  return Response.json({ menu: serializeMenu(menu) });
}

/** PUT and PATCH both replace the menu's title and items. */
async function save({ request, params }) {
  const parsed = await parseJsonBody(request);
  if (parsed.error) return parsed.error;
  const body = parsed.body;

  try {
    await upsertMenu(params.handle, {
      title: body.title,
      items: Array.isArray(body.items) ? body.items : [],
    });
    const menu = await getMenuOrThrow(params.handle);
    return Response.json({ menu: serializeMenu(menu) });
  } catch (err) {
    return mapMenuError(err);
  }
}

export default createController(routes.api.admin.v1.menus.$handle, {
  actions: {
    show,
    replace: save,
    update: save,
  },
});
