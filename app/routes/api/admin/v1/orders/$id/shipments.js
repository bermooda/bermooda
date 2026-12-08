// POST /api/admin/v1/orders/:id/shipments — create a shipment
// Requires admin-scoped API key.

import { createController } from 'remix/router';

import {
  jsonDomainError,
  parseJsonBody,
} from '#/libs/api/admin/index.server.js';
import { jsonActionError } from '#/core/events/http.server.js';
import { addShipment } from '#/core/orders/index.server.js';

import { routes } from '#/routes.js';

async function create({ request, params }) {
  const parsed = await parseJsonBody(request);
  if (parsed.error) return parsed.error;

  try {
    const shipment = await addShipment(params.id, parsed.body);
    return Response.json({ shipment }, { status: 201 });
  } catch (err) {
    return jsonActionError(err, jsonDomainError);
  }
}

export default createController(routes.api.admin.v1.orders.$id.shipments, {
  actions: {
    create,
  },
});
