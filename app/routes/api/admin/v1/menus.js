// GET /api/admin/v1/menus — list menus
// Requires admin-scoped API key.

import { createController } from 'remix/router';

import {
  DEFAULT_MENU_HANDLES,
  listMenus,
} from '#/core/content/index.server.js';

import { routes } from '#/routes.js';

async function index() {
  const menus = await listMenus();
  return Response.json({ menus, menuHandles: DEFAULT_MENU_HANDLES });
}

export default createController(routes.api.admin.v1.menus, {
  actions: {
    index,
  },
});
