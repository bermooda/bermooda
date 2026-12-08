// /admin/shipments/:id/documents: the shipment's packing slip PDF.

import { createController } from 'remix/router';

import {
  buildDocumentPdfResponse,
  buildPackingSlipFilename,
  generatePackingSlipPdf,
  loadShipmentForPackingSlip,
  mapDocumentErrorResponse,
} from '#/core/documents/index.server.js';

import { routes } from '#/routes.js';

export default createController(routes.admin.shipments.$id.documents, {
  actions: {
    async index(context) {
      const { id } = context.params;
      try {
        const shipment = await loadShipmentForPackingSlip(id);
        const pdf = await generatePackingSlipPdf(id);
        return buildDocumentPdfResponse(
          pdf,
          buildPackingSlipFilename(shipment)
        );
      } catch (err) {
        return mapDocumentErrorResponse(err);
      }
    },
  },
});
