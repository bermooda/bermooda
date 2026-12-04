// POST /api/v1/addresses/validate — validate a shipping address

import { createController } from 'remix/router';

import {
  jsonDomainError,
  parseJsonBody,
  requireMethod,
} from '#/libs/api/public/index.server';
import {
  parseValidatedAddressInput,
  validateAddress,
} from '#/core/address-validation/index.server';

import { routes } from '#/routes';

async function action({ request }) {
  const methodError = requireMethod(request, 'POST');
  if (methodError) return methodError;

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
