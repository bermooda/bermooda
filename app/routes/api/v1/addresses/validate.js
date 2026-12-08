// POST /api/v1/addresses/validate — validate a shipping address

import { createController } from 'remix/router';

import {
  jsonDomainError,
  parseJsonBody,
} from '#/libs/api/public/index.server.js';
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

export default createController(routes.api.v1.addresses.validate, {
  actions: {
    action,
  },
});
