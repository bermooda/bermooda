// The order admin pages on Remix (Phase 5.5a): the order list, the order
// detail and its actions, the returns list, and the invoice and packing slip
// downloads.

import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  slotBlocks: vi.fn(),
  loadOrdersAdminIndexData: vi.fn(),
  loadOrderAdminDetailData: vi.fn(),
  transitionOrderStatus: vi.fn(),
  updateOrderNotes: vi.fn(),
  addShipment: vi.fn(),
  markShipped: vi.fn(),
  markDelivered: vi.fn(),
  createRefund: vi.fn(),
  listReturns: vi.fn(),
  approveReturn: vi.fn(),
  completeReturn: vi.fn(),
  loadOrderForInvoice: vi.fn(),
  generateInvoicePdf: vi.fn(),
  loadShipmentForPackingSlip: vi.fn(),
  generatePackingSlipPdf: vi.fn(),
  loggerError: vi.fn(),
}));

vi.mock('#/libs/auth/admin/index.server.js', async (importOriginal) => {
  const original = await importOriginal();
  const { redirect } = await import('remix/response/redirect');
  return {
    ...original,
    adminAuthMiddleware: async (context, next) => {
      const session = await mocks.getSession();
      if (!session?.user) return redirect('/admin/login', 302);
      context.set(original.adminAuthContext, session.user);
      return next();
    },
  };
});
vi.mock('#/core/i18n/index.server.js', async (importOriginal) => ({
  ...(await importOriginal()),
  getAdminRequestLocale: vi.fn(async () => 'en'),
  loadMessages: vi.fn(async () => {
    const { readFile } = await import('node:fs/promises');
    const url = new URL('../../core/i18n/messages/en.json', import.meta.url);
    return JSON.parse(await readFile(url, 'utf8'));
  }),
}));
vi.mock('#/core/admin/slots/index.server.js', async (importOriginal) => ({
  ...(await importOriginal()),
  getAdminSlotBlockComponents: mocks.slotBlocks,
}));
vi.mock('#/core/orders/index.server.js', async (importOriginal) => ({
  ...(await importOriginal()),
  loadOrdersAdminIndexData: mocks.loadOrdersAdminIndexData,
  loadOrderAdminDetailData: mocks.loadOrderAdminDetailData,
  transitionOrderStatus: mocks.transitionOrderStatus,
  updateOrderNotes: mocks.updateOrderNotes,
}));
vi.mock('#/core/orders/fulfillment.server.js', async (importOriginal) => ({
  ...(await importOriginal()),
  addShipment: mocks.addShipment,
  markShipped: mocks.markShipped,
  markDelivered: mocks.markDelivered,
}));
vi.mock('#/core/orders/refunds.server.js', async (importOriginal) => ({
  ...(await importOriginal()),
  createRefund: mocks.createRefund,
}));
vi.mock('#/core/returns/index.server.js', async (importOriginal) => ({
  ...(await importOriginal()),
  listReturns: mocks.listReturns,
  approveReturn: mocks.approveReturn,
  completeReturn: mocks.completeReturn,
}));
vi.mock('#/core/documents/index.server.js', async (importOriginal) => ({
  ...(await importOriginal()),
  loadOrderForInvoice: mocks.loadOrderForInvoice,
  generateInvoicePdf: mocks.generateInvoicePdf,
  loadShipmentForPackingSlip: mocks.loadShipmentForPackingSlip,
  generatePackingSlipPdf: mocks.generatePackingSlipPdf,
}));
vi.mock('#/utils/logger.server.js', () => ({
  default: {
    error: mocks.loggerError,
    warn: vi.fn(),
    info: vi.fn(),
    debug: vi.fn(),
  },
}));
vi.mock('#/libs/alerting/index.server.js', async (importOriginal) => ({
  ...(await importOriginal()),
  sendErrorAlert: vi.fn(),
}));

import { fetchApp } from '#/test/helpers/router.js';

const ADMIN = { id: 'u1', name: 'Ada Lovelace', email: 'ada@example.com' };

/**
 * @param {string} path
 * @param {Record<string, string>} fields
 */
function post(path, fields) {
  const body = new FormData();
  for (const [name, value] of Object.entries(fields)) body.set(name, value);
  return fetchApp(path, { method: 'POST', body });
}

/** @param {string} path */
async function html(path) {
  const response = await fetchApp(path);
  expect(response.status).toBe(200);
  return response.text();
}

const ORDER = {
  id: 'o1',
  orderNumber: 'BM-1001',
  status: 'paid',
  email: 'grace@example.com',
  currency: 'USD',
  subtotalCents: 4000,
  shippingCents: 500,
  taxCents: 0,
  discountCents: 300,
  totalCents: 4200,
  paymentProvider: 'stripe',
  paymentIntentId: 'pi_123',
  couponCode: null,
  notes: 'Gift wrap',
  createdAt: '2026-12-01T10:00:00.000Z',
  customer: { name: 'Grace Hopper' },
  shippingAddressJson: JSON.stringify({
    name: 'Grace Hopper',
    line1: '1 Navy Way',
    city: 'Arlington',
    country: 'US',
  }),
  billingAddressJson: null,
  lines: [
    {
      id: 'l1',
      title: 'Compiler',
      sku: 'CMP-1',
      quantity: 2,
      fulfilledQuantity: 0,
      returnedQuantity: 0,
      priceCents: 2000,
      totalCents: 4000,
    },
  ],
  shipments: [
    {
      id: 's1',
      status: 'shipped',
      carrier: 'UPS',
      trackingNumber: '1Z',
      trackingUrl: null,
      shippedAt: '2026-12-02T10:00:00.000Z',
    },
  ],
  returns: [
    {
      id: 'ret-00000001',
      status: 'received',
      resolution: null,
      reason: 'Too fast',
      lines: [{ id: 'rl1', title: 'Compiler', quantity: 1, restocked: true }],
    },
  ],
  refunds: [],
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getSession.mockResolvedValue({ user: ADMIN });
  mocks.slotBlocks.mockResolvedValue([]);
  mocks.loadOrdersAdminIndexData.mockResolvedValue({
    rows: [
      {
        id: 'o1',
        orderNumber: 'BM-1001',
        email: 'grace@example.com',
        status: 'paid',
        currency: 'USD',
        totalCents: 4200,
        createdAt: '2026-12-01T10:00:00.000Z',
      },
    ],
    total: 1,
    pendingCount: 0,
    paidCount: 1,
    fulfilledCount: 0,
    page: 1,
    pageSize: 20,
    totalPages: 1,
    q: 'grace',
    status: 'paid',
  });
  mocks.loadOrderAdminDetailData.mockResolvedValue(ORDER);
  mocks.addShipment.mockResolvedValue({ id: 's2' });
  mocks.listReturns.mockResolvedValue({
    returns: [
      {
        id: 'ret-00000001',
        orderId: 'o1',
        status: 'requested',
        resolution: 'store_credit',
        createdAt: new Date('2026-12-03T10:00:00Z'),
        order: { orderNumber: 'BM-1001', email: 'grace@example.com' },
        lines: [{ title: 'Compiler' }, { title: null }],
      },
    ],
    page: 1,
    limit: 20,
    total: 1,
    totalPages: 1,
  });
});

describe('the order pages', () => {
  it('require an admin session', async () => {
    mocks.getSession.mockResolvedValue(null);
    for (const path of [
      '/admin/orders',
      '/admin/orders/o1',
      '/admin/orders/o1/documents',
      '/admin/returns',
      '/admin/shipments/s1/documents',
    ]) {
      const response = await fetchApp(path);
      expect(response.status, path).toBe(302);
    }
    expect(mocks.generateInvoicePdf).not.toHaveBeenCalled();
  });

  it('list orders with stats, rows that link and the filters kept', async () => {
    const page = await html('/admin/orders?q=grace&status=paid&page=1');
    expect(mocks.loadOrdersAdminIndexData).toHaveBeenCalledWith(
      expect.any(Request),
      { pageSize: 20 }
    );
    expect(page).toContain('BM-1001');
    expect(page).toContain('$42.00');
    expect(page).toMatch(
      /<tr[^>]*role="link"[^>]*data-href="\/admin\/orders\/o1"/
    );
    // The search keeps the status; the status select keeps the search.
    expect(page).toContain(
      '<input type="hidden" name="status" value="paid" />'
    );
    expect(page).toMatch(/<select name="status" form="order-status-filter"/);
    expect(page).toMatch(
      /<form id="order-status-filter" method="get" hidden><input type="hidden" name="q" value="grace" \/>/
    );
  });

  it('answer 404 for an unknown order', async () => {
    mocks.loadOrderAdminDetailData.mockResolvedValue(null);
    const response = await fetchApp('/admin/orders/nope');
    expect(response.status).toBe(404);
  });

  it('show an order with plugin blocks, transitions and download links', async () => {
    const page = await html('/admin/orders/o1');
    expect(mocks.slotBlocks).toHaveBeenCalledWith('order.detail', {
      order: ORDER,
    });
    expect(page).toContain('Grace Hopper (grace@example.com)');
    expect(page).toContain('1 Navy Way');
    // `paid` can be fulfilled or cancelled.
    expect(page).toContain(
      '<input type="hidden" name="status" value="fulfilled" />'
    );
    expect(page).toContain(
      '<input type="hidden" name="status" value="cancelled" />'
    );
    // PDF downloads load as documents.
    expect(page).toMatch(
      /href="\/admin\/orders\/o1\/documents"[^>]*data-rmx-document=""/
    );
    expect(page).toMatch(
      /href="\/admin\/shipments\/s1\/documents"[^>]*data-rmx-document=""/
    );
    // A received return can be refunded or credited.
    expect(page).toContain(
      '<input type="hidden" name="resolution" value="store_credit" />'
    );
    expect(page).toContain('name="ship-qty-l1"');
  });

  it('add a shipment with its quantities and mark it shipped', async () => {
    const response = await post('/admin/orders/o1', {
      'intent': 'add-shipment',
      'carrier': ' DHL ',
      'trackingNumber': '',
      'trackingUrl': '',
      'ship-qty-l1': '2',
      'ship-qty-l2': '0',
    });
    expect(response.status).toBe(200);
    expect(mocks.addShipment).toHaveBeenCalledWith('o1', {
      carrier: 'DHL',
      trackingNumber: null,
      trackingUrl: null,
      lines: [{ orderLineId: 'l1', quantity: 2 }],
    });
    expect(mocks.markShipped).toHaveBeenCalledWith('s2', {
      carrier: 'DHL',
      trackingNumber: null,
      trackingUrl: null,
    });
    expect(await response.text()).toContain('Saved successfully.');
  });

  it('complete a return with the chosen resolution', async () => {
    const response = await post('/admin/orders/o1', {
      intent: 'complete-return',
      returnId: 'ret-00000001',
      resolution: 'store_credit',
    });
    expect(response.status).toBe(200);
    expect(mocks.completeReturn).toHaveBeenCalledWith('ret-00000001', {
      resolution: 'store_credit',
    });
  });

  it('re-render with 400 for an invalid transition', async () => {
    mocks.transitionOrderStatus.mockRejectedValue(
      Object.assign(new Error('nope'), {
        code: 'INVALID_ORDER_STATUS_TRANSITION',
      })
    );
    const response = await post('/admin/orders/o1', {
      intent: 'update-status',
      status: 'refunded',
    });
    expect(response.status).toBe(400);
    expect(await response.text()).toContain('Invalid status transition.');
    expect(mocks.loggerError).not.toHaveBeenCalled();
  });

  it('show an unexpected failure as the form error, logged', async () => {
    mocks.createRefund.mockRejectedValue(new Error('gateway down'));
    const response = await post('/admin/orders/o1', {
      intent: 'add-refund',
      amountCents: '100',
      reason: '',
    });
    expect(response.status).toBe(400);
    const page = await response.text();
    expect(page).toContain('Could not create refund.');
    expect(page).not.toContain('gateway down');
    expect(mocks.loggerError).toHaveBeenCalled();
  });

  it('reject an unknown intent', async () => {
    const response = await post('/admin/orders/o1', { intent: 'toString' });
    expect(response.status).toBe(400);
    expect(await response.text()).toContain('Unknown intent.');
  });
});

describe('the returns page', () => {
  it('lists returns with status pills and rows that open the order', async () => {
    const page = await html('/admin/returns?status=requested&page=2');
    expect(mocks.listReturns).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'requested', limit: 20 })
    );
    expect(page).toMatch(/<a href="\/admin\/returns"[^>]*>All<\/a>/);
    expect(page).toMatch(
      /<a href="\/admin\/returns\?status=received"[^>]*>Received<\/a>/
    );
    expect(page).toMatch(
      /<a href="\/admin\/returns\?status=requested" aria-current="page"/
    );
    expect(page).toMatch(
      /<tr[^>]*role="link"[^>]*data-href="\/admin\/orders\/o1"/
    );
    expect(page).toContain('Compiler, Item');
    expect(page).toContain('Store credit');
  });
});

describe('the document downloads', () => {
  it('send the invoice PDF', async () => {
    mocks.loadOrderForInvoice.mockResolvedValue({ orderNumber: 'BM-1001' });
    mocks.generateInvoicePdf.mockResolvedValue(Buffer.from('%PDF-1.7'));
    const response = await fetchApp('/admin/orders/o1/documents');
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('application/pdf');
    expect(response.headers.get('content-disposition')).toContain('BM-1001');
    expect(mocks.generateInvoicePdf).toHaveBeenCalledWith('o1');
  });

  it('send the packing slip PDF', async () => {
    mocks.loadShipmentForPackingSlip.mockResolvedValue({
      id: 's1',
      order: { orderNumber: 'BM-1001' },
    });
    mocks.generatePackingSlipPdf.mockResolvedValue(Buffer.from('%PDF-1.7'));
    const response = await fetchApp('/admin/shipments/s1/documents');
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('application/pdf');
    expect(mocks.generatePackingSlipPdf).toHaveBeenCalledWith('s1');
  });

  it('answer 404 JSON for an unknown order', async () => {
    mocks.loadOrderForInvoice.mockRejectedValue(
      Object.assign(new Error('Order not found'), { code: 'NOT_FOUND' })
    );
    const response = await fetchApp('/admin/orders/nope/documents');
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({
      error: 'Order not found',
      code: 'NOT_FOUND',
    });
  });
});
