// GET /api/admin/v1/orders/:id/documents/invoice — download invoice PDF
// Requires admin-scoped API key.

import { createController } from 'remix/router';

import {
  buildDocumentPdfResponse,
  buildInvoiceFilename,
  generateInvoicePdf,
  loadOrderForInvoice,
  mapDocumentErrorResponse,
} from '#/core/documents/index.server.js';

import { routes } from '#/routes.js';

async function index({ params }) {
  try {
    const order = await loadOrderForInvoice(params.id);
    const pdf = await generateInvoicePdf(params.id);
    return buildDocumentPdfResponse(pdf, buildInvoiceFilename(order));
  } catch (err) {
    return mapDocumentErrorResponse(err);
  }
}

export default createController(
  routes.api.admin.v1.orders.$id.documents.invoice,
  {
    actions: {
      index,
    },
  }
);
