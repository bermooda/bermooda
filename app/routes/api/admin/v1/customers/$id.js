// GET /api/admin/v1/customers/:id — get customer
// PATCH /api/admin/v1/customers/:id — update customer
// Requires admin-scoped API key.

import { createController } from 'remix/router';

import {
  jsonDomainError,
  parseJsonBody,
  requireMethod,
} from '#/libs/api/admin/index.server';
import { getCustomer, updateCustomer } from '#/core/customers/index.server';

import { routes } from '#/routes';

async function show({ params }) {
  const customer = await getCustomer(params.id);
  if (!customer) {
    return Response.json({ error: 'Customer not found' }, { status: 404 });
  }

  return Response.json({ customer });
}

async function update({ request, params }) {
  const methodError = requireMethod(request, 'PATCH');
  if (methodError) return methodError;

  const parsed = await parseJsonBody(request);
  if (parsed.error) return parsed.error;
  const body = parsed.body;

  try {
    const customer = await updateCustomer(params.id, body);
    return Response.json({ customer });
  } catch (err) {
    return jsonDomainError(err);
  }
}

export default createController(routes.api.admin.v1.customers.$id, {
  actions: {
    show,
    update,
  },
});
