// /admin/orders/:id/documents: the order's invoice PDF.

import { createController } from 'remix/router';

import {
  buildDocumentPdfResponse,
  buildInvoiceFilename,
  generateInvoicePdf,
  loadOrderForInvoice,
  mapDocumentErrorResponse,
} from '#/core/documents/index.server.js';

import { routes } from '#/routes.js';

export default createController(routes.admin.orders.$id.documents, {
  actions: {
    async index(context) {
      const { id } = context.params;
      try {
        const order = await loadOrderForInvoice(id);
        const pdf = await generateInvoicePdf(id);
        return buildDocumentPdfResponse(pdf, buildInvoiceFilename(order));
      } catch (err) {
        return mapDocumentErrorResponse(err);
      }
    },
  },
});
