// GET /api/admin/v1/quotes/:id — get quote
// PATCH /api/admin/v1/quotes/:id — update quote status
// Requires admin-scoped API key.

import { createController } from 'remix/router';

import {
  createDomainErrorMapper,
  parseJsonBody,
  requireMethod,
} from '#/libs/api/admin/index.server';
import {
  acceptQuote,
  getQuote,
  parseUpdateQuoteStatusInput,
  sendQuote,
  updateQuoteStatus,
} from '#/core/b2b/index.server';

import { routes } from '#/routes';

const mapQuoteError = createDomainErrorMapper({
  notFound: ['NOT_FOUND'],
  badRequest: ['INVALID_QUOTE_STATUS'],
});

async function show({ params }) {
  try {
    const quote = await getQuote(params.id);
    return Response.json({ quote });
  } catch (err) {
    return mapQuoteError(err);
  }
}

async function update({ request, params }) {
  const methodError = requireMethod(request, 'PATCH');
  if (methodError) return methodError;

  const parsed = await parseJsonBody(request);
  if (parsed.error) return parsed.error;
  const body = parsed.body;

  try {
    if (body.action === 'send') {
      const quote = await sendQuote(params.id);
      return Response.json({ quote });
    }

    if (body.action === 'accept') {
      const quote = await acceptQuote(params.id, body.orderId);
      return Response.json({ quote });
    }

    parseUpdateQuoteStatusInput(body);
    const quote = await updateQuoteStatus(params.id, body);
    return Response.json({ quote });
  } catch (err) {
    return mapQuoteError(err);
  }
}

export default createController(routes.api.admin.v1.quotes.$id, {
  actions: {
    show,
    update,
  },
});
