// app/core/documents/index.test.server.js

import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import {
  OrderLine,
  Shipment,
  ShipmentLine,
} from '#/libs/db/schema/index.server.js';

import { resetDatabase } from '#/test/helpers/db.js';
import { clearAllMocks, fn, mockModule } from '#/test/helpers/mock.js';
import { insertOrder, insertRow } from '#/test/helpers/rows.js';

await mockModule('#/libs/config/index.js', {
  PLATFORM_NAME: 'bermooda',
  default: {},
});

await mockModule('#/core/settings/index.server.js', {
  SETTING_KEYS: { SHOP_NAME: 'shopName' },
  get: fn(async () => 'Acme Shop'),
});

const {
  buildDocumentPdfResponse,
  buildInvoiceFilename,
  buildPackingSlipFilename,
  formatAddressLines,
  generateInvoicePdf,
  generatePackingSlipPdf,
  loadOrderForInvoice,
  loadShipmentForPackingSlip,
  mapDocumentErrorResponse,
  parseAddressJson,
  resolvePackingSlipLines,
} = await import('#/core/documents/index.server.js');

const sampleShipment = {
  id: 'ship-abcdef12',
  orderId: 'order-1',
  carrier: 'UPS',
  trackingNumber: '1Z999',
  lines: [
    {
      quantity: 1,
      orderLine: { title: 'Widget', sku: 'W-1' },
    },
  ],
  order: {
    orderNumber: 'ORD-123',
    shippingAddressJson: JSON.stringify({ line1: '123 Main' }),
  },
};

describe('documents helpers', () => {
  beforeEach(() => {
    clearAllMocks();
  });

  it('parseAddressJson returns empty object for invalid JSON', () => {
    expect(parseAddressJson('not-json')).toEqual({});
    expect(parseAddressJson(null)).toEqual({});
  });

  it('formatAddressLines normalizes printable address lines', () => {
    expect(
      formatAddressLines({
        name: 'Jane Doe',
        line1: '123 Main St',
        city: 'NYC',
        state: 'NY',
        postalCode: '10001',
        country: 'US',
      })
    ).toEqual(['Jane Doe', '123 Main St', 'NYC, NY, 10001', 'US']);
  });

  it('buildInvoiceFilename prefers order number', () => {
    expect(
      buildInvoiceFilename({ id: 'order-1', orderNumber: 'ORD-123' })
    ).toBe('invoice-ORD-123.pdf');
    expect(buildInvoiceFilename({ id: 'order-1' })).toBe('invoice-order-1.pdf');
  });

  it('buildPackingSlipFilename includes order number and shipment suffix', () => {
    expect(buildPackingSlipFilename(sampleShipment)).toBe(
      'packing-slip-ORD-123-ABCDEF12.pdf'
    );
  });

  it('buildDocumentPdfResponse sets PDF headers', () => {
    const response = buildDocumentPdfResponse(
      Buffer.from('%PDF'),
      'invoice.pdf'
    );
    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toBe('application/pdf');
    expect(response.headers.get('Content-Disposition')).toBe(
      'attachment; filename="invoice.pdf"'
    );
  });

  it('mapDocumentErrorResponse maps NOT_FOUND to 404', async () => {
    const response = mapDocumentErrorResponse(
      Object.assign(new Error('Order not found'), { code: 'NOT_FOUND' })
    );
    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toEqual({
      error: 'Order not found',
      code: 'NOT_FOUND',
    });
  });
});

/** An order with two lines (the second created later) and a shipment. */
async function insertOrderAndShipment() {
  const order = await insertOrder({
    orderNumber: 'ORD-123',
    status: 'paid',
    totalCents: 1600,
    shippingAddressJson: JSON.stringify({
      name: 'Jane Doe',
      line1: '123 Main',
    }),
  });
  const widget = await insertRow(OrderLine, {
    orderId: order.id,
    title: 'Widget',
    sku: 'W-1',
    quantity: 1,
    priceCents: 1000,
    totalCents: 1000,
    createdAt: new Date('2026-01-01'),
  });
  await insertRow(OrderLine, {
    orderId: order.id,
    title: 'Gadget',
    sku: 'G-1',
    quantity: 2,
    priceCents: 300,
    totalCents: 600,
    createdAt: new Date('2026-01-02'),
  });
  const shipment = await insertRow(Shipment, {
    orderId: order.id,
    carrier: 'UPS',
    trackingNumber: '1Z999',
  });
  return { order, widget, shipment };
}

describe('documents loaders', () => {
  beforeEach(async () => {
    await resetDatabase();
    clearAllMocks();
  });

  it('loadOrderForInvoice returns the order with lines in order', async () => {
    const { order } = await insertOrderAndShipment();

    const loaded = await loadOrderForInvoice(order.id);

    expect(loaded.orderNumber).toBe('ORD-123');
    expect(loaded.lines.map((line) => line.title)).toEqual([
      'Widget',
      'Gadget',
    ]);
  });

  it('loadOrderForInvoice throws NOT_FOUND for missing order', async () => {
    await expect(loadOrderForInvoice('missing')).rejects.toMatchObject({
      code: 'NOT_FOUND',
      message: 'Order not found',
    });
  });

  it('loadShipmentForPackingSlip returns shipment, lines and order', async () => {
    const { order, widget, shipment } = await insertOrderAndShipment();
    await insertRow(ShipmentLine, {
      shipmentId: shipment.id,
      orderLineId: widget.id,
      quantity: 1,
    });

    const loaded = await loadShipmentForPackingSlip(shipment.id);

    expect(loaded.order.id).toBe(order.id);
    expect(loaded.lines).toMatchObject([
      { quantity: 1, orderLine: { title: 'Widget', sku: 'W-1' } },
    ]);
    expect(await resolvePackingSlipLines(loaded)).toEqual([
      { title: 'Widget', sku: 'W-1', quantity: 1 },
    ]);
  });

  it('loadShipmentForPackingSlip throws NOT_FOUND for missing shipment', async () => {
    await expect(loadShipmentForPackingSlip('missing')).rejects.toMatchObject({
      code: 'NOT_FOUND',
      message: 'Shipment not found',
    });
  });

  it('resolvePackingSlipLines falls back to order lines', async () => {
    const { shipment } = await insertOrderAndShipment();

    const lines = await resolvePackingSlipLines(
      await loadShipmentForPackingSlip(shipment.id)
    );

    expect(lines).toEqual([
      { title: 'Widget', sku: 'W-1', quantity: 1 },
      { title: 'Gadget', sku: 'G-1', quantity: 2 },
    ]);
  });
});

describe('documents PDF generation', () => {
  beforeEach(async () => {
    await resetDatabase();
    clearAllMocks();
  });

  it('generateInvoicePdf returns a PDF buffer', async () => {
    const { order } = await insertOrderAndShipment();

    const pdf = await generateInvoicePdf(order.id);
    expect(Buffer.isBuffer(pdf)).toBe(true);
    expect(pdf.length).toBeGreaterThan(100);
    expect(pdf.subarray(0, 4).toString()).toBe('%PDF');
  });

  it('generateInvoicePdf throws for missing order', async () => {
    await expect(generateInvoicePdf('missing')).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });

  it('generatePackingSlipPdf returns a PDF buffer', async () => {
    const { shipment } = await insertOrderAndShipment();

    const pdf = await generatePackingSlipPdf(shipment.id);
    expect(Buffer.isBuffer(pdf)).toBe(true);
    expect(pdf.subarray(0, 4).toString()).toBe('%PDF');
  });

  it('generatePackingSlipPdf throws for missing shipment', async () => {
    await expect(generatePackingSlipPdf('missing')).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });
});
