// POST /api/admin/v1/address-validation/validate

import { createController } from 'remix/router';

import {
  jsonDomainError,
  parseJsonBody,
} from '#/libs/api/admin/index.server.js';
import {
  parseValidatedAddressInput,
  validateAddress,
} from '#/core/address-validation/index.server.js';

import { routes } from '#/routes.js';

async function action({ request }) {
  const parsed = await parseJsonBody(request);
  if (parsed.error) return parsed.error;

  try {
    const address = parseValidatedAddressInput(parsed.body);
    const result = await validateAddress(address);
    return Response.json({ validation: result });
  } catch (err) {
    return jsonDomainError(err, { defaultStatus: 422 });
  }
}

export default createController(
  routes.api.admin.v1.addressValidation.validate,
  {
    actions: {
      action,
    },
  }
);
