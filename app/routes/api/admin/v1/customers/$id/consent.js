// GET /api/admin/v1/customers/:id/consent — consent summary
// PATCH /api/admin/v1/customers/:id/consent — update consent
// Requires admin-scoped API key.

import { createController } from 'remix/router';

import {
  createDomainErrorMapper,
  parseJsonBody,
} from '#/libs/api/admin/index.server.js';
import {
  getCustomerConsentSummary,
  parseUpdateConsentInput,
  updateCustomerConsent,
} from '#/core/gdpr/index.server.js';

import { routes } from '#/routes.js';

const mapGdprError = createDomainErrorMapper({
  notFound: ['NOT_FOUND'],
});

async function index({ params }) {
  try {
    const summary = await getCustomerConsentSummary(params.id);
    return Response.json(summary);
  } catch (err) {
    return mapGdprError(err);
  }
}

async function update({ request, params }) {
  const parsed = await parseJsonBody(request, {
    invalidMessage: 'Invalid JSON',
  });
  if (parsed.error) return parsed.error;
  const body = parsed.body;

  const input = parseUpdateConsentInput(body);
  if (input.analytics === undefined && input.marketing === undefined) {
    return Response.json(
      { error: 'Provide analytics and/or marketing consent flags.' },
      { status: 400 }
    );
  }

  try {
    const consent = await updateCustomerConsent(params.id, input);
    return Response.json({ customerId: params.id, consent });
  } catch (err) {
    return mapGdprError(err);
  }
}

export default createController(routes.api.admin.v1.customers.$id.consent, {
  actions: {
    index,
    update,
  },
});
