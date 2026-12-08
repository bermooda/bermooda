// GET /api/admin/v1/shipments/:id/documents/packing-slip — download packing slip PDF
// Requires admin-scoped API key.

import { createController } from 'remix/router';

import {
  buildDocumentPdfResponse,
  buildPackingSlipFilename,
  generatePackingSlipPdf,
  loadShipmentForPackingSlip,
  mapDocumentErrorResponse,
} from '#/core/documents/index.server.js';

import { routes } from '#/routes.js';

async function index({ params }) {
  try {
    const shipment = await loadShipmentForPackingSlip(params.id);
    const pdf = await generatePackingSlipPdf(params.id);
    return buildDocumentPdfResponse(pdf, buildPackingSlipFilename(shipment));
  } catch (err) {
    return mapDocumentErrorResponse(err);
  }
}

export default createController(
  routes.api.admin.v1.shipments.$id.documents.packingSlip,
  {
    actions: {
      index,
    },
  }
);
