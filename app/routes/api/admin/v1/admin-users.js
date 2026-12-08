// GET /api/admin/v1/admin-users — list admin/staff users
// Requires admin-scoped API key.

import { createController } from 'remix/router';

import { listAdminUsers } from '#/core/rbac/index.server.js';

import { routes } from '#/routes.js';

async function index() {
  const users = await listAdminUsers();
  return Response.json({ users, total: users.length });
}

export default createController(routes.api.admin.v1.adminUsers, {
  actions: {
    index,
  },
});
