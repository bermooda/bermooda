// GET /api/admin/v1/admin-users/:id — get admin/staff user
// PATCH /api/admin/v1/admin-users/:id — update admin/staff role
// Requires admin-scoped API key.

import { createController } from 'remix/router';

import {
  jsonDomainError,
  parseJsonBody,
} from '#/libs/api/admin/index.server.js';
import { getAdminUser, updateAdminUserRole } from '#/core/rbac/index.server.js';

import { routes } from '#/routes.js';

async function show({ params }) {
  const user = await getAdminUser(params.id);
  if (!user) {
    return Response.json({ error: 'Admin user not found' }, { status: 404 });
  }

  return Response.json({ user });
}

async function update({ request, params }) {
  const parsed = await parseJsonBody(request);
  if (parsed.error) return parsed.error;
  const body = parsed.body;

  try {
    const user = await updateAdminUserRole(params.id, body.role);
    return Response.json({ user });
  } catch (err) {
    return jsonDomainError(err);
  }
}

export default createController(routes.api.admin.v1.adminUsers.$id, {
  actions: {
    show,
    update,
  },
});
