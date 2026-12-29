// The read-only admin pages on Remix (Phase 5.3): dashboard, audit log,
// reports, reviews, back-in-stock and wishlists.

import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { expectCalledWith, match } from '#/test/helpers/expect.js';
import { clearAllMocks, fn, mockModule } from '#/test/helpers/mock.js';

const mocks = {
  getSession: fn(),
  dashboard: fn(),
  slotBlocks: fn(),
  listAuditLogs: fn(),
  report: fn(),
  listScheduledExports: fn(),
  deleteScheduledExport: fn(),
  queueScheduledExport: fn(),
  createScheduledExport: fn(),
  resolveExportDownload: fn(),
  recordAdminAudit: fn(),
  listReviews: fn(),
  moderateReview: fn(),
  deleteReview: fn(),
  backInStock: fn(),
  deleteSubscription: fn(),
  wishlists: fn(),
  deleteWishlistItem: fn(),
};

await mockModule(
  '#/core/settings/index.server.js',
  {
    get: fn(async () => 'EUR'),
  },
  { actual: true }
);
await mockModule(
  '#/libs/auth/admin/index.server.js',
  await (async (importOriginal) => {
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
  })(() => import('#/libs/auth/admin/index.server.js'))
);
await mockModule(
  '#/core/i18n/index.server.js',
  {
    getAdminRequestLocale: fn(async () => 'en'),
    loadMessages: fn(async () => {
      const { readFile } = await import('node:fs/promises');
      const url = new URL('../../core/i18n/messages/en.json', import.meta.url);
      return JSON.parse(await readFile(url, 'utf8'));
    }),
  },
  { actual: true }
);
await mockModule(
  '#/core/reporting/index.server.js',
  {
    loadAdminDashboardData: mocks.dashboard,
    getDashboardReport: mocks.report,
  },
  { actual: true }
);
await mockModule(
  '#/core/admin/slots/index.server.js',
  {
    getAdminSlotBlockComponents: mocks.slotBlocks,
  },
  { actual: true }
);
await mockModule(
  '#/core/audit/index.server.js',
  {
    listAuditLogs: mocks.listAuditLogs,
    recordAdminAudit: mocks.recordAdminAudit,
  },
  { actual: true }
);
await mockModule(
  '#/core/exports/index.server.js',
  {
    listScheduledExports: mocks.listScheduledExports,
    deleteScheduledExport: mocks.deleteScheduledExport,
    createScheduledExport: mocks.createScheduledExport,
    resolveExportDownload: mocks.resolveExportDownload,
  },
  { actual: true }
);
await mockModule('#/core/exports/job.server.js', {
  queueScheduledExport: mocks.queueScheduledExport,
});
await mockModule(
  '#/core/reviews/index.server.js',
  {
    listReviews: mocks.listReviews,
    countPendingReviews: fn(async () => 3),
    moderateReview: mocks.moderateReview,
    deleteReview: mocks.deleteReview,
  },
  { actual: true }
);
await mockModule(
  '#/core/back-in-stock/index.server.js',
  {
    loadBackInStockAdminIndexData: mocks.backInStock,
    deleteBackInStockSubscription: mocks.deleteSubscription,
  },
  { actual: true }
);
await mockModule(
  '#/core/wishlists/index.server.js',
  {
    loadWishlistAdminIndexData: mocks.wishlists,
    deleteWishlistItem: mocks.deleteWishlistItem,
  },
  { actual: true }
);

const { jsx } = await import('remix/component/jsx-runtime');
const { fetchApp } = await import('#/test/helpers/router.js');

const ADMIN = {
  id: 'u1',
  name: 'Ada Lovelace',
  email: 'ada@example.com',
  role: 'admin',
};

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

beforeEach(() => {
  clearAllMocks();
  mocks.getSession.mockResolvedValue({ user: ADMIN });
  mocks.slotBlocks.mockResolvedValue([]);
  mocks.dashboard.mockResolvedValue({
    totalOrders: 1234,
    totalRevenueCents: 500000,
    otherRevenue: [{ currency: 'USD', totalCents: 4200 }],
    abandonedCheckouts: 2,
    lowStockCount: 5,
    recentOrders: [
      {
        id: 'o1',
        orderNumber: 'BM-1001',
        status: 'paid',
        totalCents: 4200,
        currency: 'USD',
        email: 'buyer@example.com',
        createdAt: new Date('2026-12-01T10:00:00Z'),
      },
    ],
  });
  mocks.listAuditLogs.mockResolvedValue({
    auditLogs: [],
    total: 0,
    page: 1,
    totalPages: 1,
  });
  mocks.report.mockResolvedValue({
    overview: {
      currency: 'EUR',
      byCurrency: [{ currency: 'EUR', paidOrders: 1, revenueCents: 1000 }],
      revenueCents: 1000,
      paidOrders: 1,
      aovCents: 1000,
      taxCents: 0,
      discountCents: 0,
      refundCents: 0,
      refundCount: 0,
      orderCount: 1,
      conversionRate: 50,
      completedCheckouts: 1,
      startedCheckouts: 2,
    },
    salesOverTime: [],
    salesByProduct: [],
    salesByCategory: [],
  });
  mocks.listScheduledExports.mockResolvedValue({
    scheduledExports: [
      {
        id: 'se1',
        label: 'Weekly orders',
        exportType: 'orders',
        schedule: 'weekly',
        lastRunAt: null,
        runs: [{ id: 'run1', status: 'completed', hasFileContent: true }],
      },
      {
        id: 'se2',
        label: 'Old products',
        exportType: 'products',
        schedule: 'monthly',
        lastRunAt: null,
        runs: [{ id: 'run2', status: 'completed', hasFileContent: false }],
      },
    ],
  });
  mocks.listReviews.mockResolvedValue({
    reviews: [
      {
        id: 'r1',
        productTitle: 'Linen shirt',
        customerName: 'Grace',
        rating: 4,
        body: 'Nice',
        status: 'pending',
        verifiedPurchase: true,
      },
    ],
    total: 41,
    page: 2,
  });
  mocks.backInStock.mockResolvedValue({
    subscriptions: [],
    total: 0,
    page: 1,
  });
  mocks.wishlists.mockResolvedValue({ items: [], total: 0, page: 1 });
});

describe('/admin/dashboard', () => {
  it('requires a session', async () => {
    mocks.getSession.mockResolvedValue(null);
    const response = await fetchApp('/admin/dashboard');
    expect(response.status).toBe(302);
  });

  it('shows the KPIs and links recent orders to the order page', async () => {
    const page = await html('/admin/dashboard');
    expect(page).toContain('<title>Admin Dashboard</title>');
    expect(page).toContain('1,234');
    expect(page).toContain('€5,000.00');
    expect(page).toContain('+ $42.00');
    expect(page).toContain('BM-1001');
    expect(page).toMatch(/<tr[^>]*data-href="\/admin\/orders\/o1"/);
    expect(page).toMatch(/<a[^>]*href="\/admin\/orders\/o1"/);
    expect(page).not.toMatch(
      /<a[^>]*href="\/admin\/orders\/o1"[^>]*data-rmx-document/
    );
  });

  it('renders the dashboard.widgets plugin blocks with the slot props', async () => {
    function Widget(handle) {
      return () =>
        jsx('p', { children: `Orders: ${handle.props.totalOrders}` });
    }
    mocks.slotBlocks.mockResolvedValue([
      { pluginId: 'demo-plugin', component: Widget },
    ]);
    const page = await html('/admin/dashboard');
    expect(page).toContain(
      '<div class="contents" data-plugin-block="demo-plugin"><p>Orders: 1234</p></div>'
    );
    expectCalledWith(
      mocks.slotBlocks,
      'dashboard.widgets',
      match.objectContaining({ totalOrders: 1234 })
    );
  });
});

describe('/admin/audit-log', () => {
  it('passes the filters and keeps them when paging', async () => {
    mocks.listAuditLogs.mockResolvedValue({
      auditLogs: [
        {
          id: 'a1',
          createdAt: new Date('2026-12-01T10:00:00Z'),
          actorType: 'admin',
          actorEmail: 'ada@example.com',
          action: 'product.updated',
          entityType: 'product',
          entityId: 'p1',
          diff: { title: 'New' },
        },
      ],
      total: 60,
      page: 1,
      totalPages: 3,
    });
    const page = await html('/admin/audit-log?action=product.updated');
    expectCalledWith(
      mocks.listAuditLogs,
      match.objectContaining({ action: 'product.updated' })
    );
    expect(page).toContain('value="product.updated"');
    expect(page).toContain('{"title":"New"}');
    // Paging is a GET form that keeps the filter.
    expect(page).toContain(
      '<input type="hidden" name="action" value="product.updated"'
    );
    expect(page).toMatch(/name="page" value="2"/);
  });
});

describe('/admin/reports', () => {
  it('shows the metrics, exports and scheduled exports', async () => {
    const page = await html('/admin/reports?startDate=2026-11-01');
    expect(page).toContain('<title>Reports — Admin</title>');
    expect(page).toContain(
      'href="/admin/reports/export?startDate=2026-11-01&amp;type=orders"'
    );
    expect(page).toContain('Weekly orders');
    expect(page).toContain('href="/admin/reports/export?runId=run1"');
    // The file of an old run has been cleared.
    expect(page).not.toContain('runId=run2');
  });

  it('offers a currency only when there are several', async () => {
    expect(await html('/admin/reports')).not.toContain('name="currency"');

    const report = await mocks.report();
    mocks.report.mockResolvedValue({
      ...report,
      overview: {
        ...report.overview,
        currency: 'USD',
        byCurrency: [{ currency: 'EUR' }, { currency: 'USD' }],
      },
    });
    const page = await html('/admin/reports?currency=usd');

    expect(mocks.report.mock.calls.at(-1).arguments[0].currency).toBe('USD');
    expect(page).toMatch(/<option[^>]*value="USD"[^>]*selected/);
    expect(page).toContain('$10.00');
  });

  it('queues a scheduled export and redirects back', async () => {
    const response = await post('/admin/reports?startDate=2026-11-01', {
      intent: 'run-scheduled-export',
      id: 'se1',
    });
    expect(response.status).toBe(302);
    expect(response.headers.get('Location')).toBe(
      '/admin/reports?startDate=2026-11-01'
    );
    expect(mocks.queueScheduledExport).toHaveBeenCalledWith({
      scheduledExportId: 'se1',
    });
    expectCalledWith(
      mocks.recordAdminAudit,
      match.objectContaining({
        user: match.objectContaining({ id: 'u1' }),
        action: 'scheduled_export.queued',
      })
    );
  });

  it('answers 400 for an unknown scheduled export', async () => {
    mocks.deleteScheduledExport.mockRejectedValue(
      Object.assign(new Error('Not found'), { code: 'NOT_FOUND' })
    );
    const response = await post('/admin/reports', {
      intent: 'delete-scheduled-export',
      id: 'nope',
    });
    expect(response.status).toBe(400);
    expect(mocks.recordAdminAudit).not.toHaveBeenCalled();
  });
});

describe('/admin/reports/export', () => {
  it('downloads the CSV', async () => {
    mocks.resolveExportDownload.mockResolvedValue({
      csv: 'id\n1\n',
      filename: 'orders.csv',
      auditEntityId: 'orders',
      auditMetadata: {},
    });
    const response = await fetchApp('/admin/reports/export?type=orders');
    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Disposition')).toBe(
      'attachment; filename="orders.csv"'
    );
    expect(await response.text()).toBe('id\n1\n');
  });

  it('renders the 404 page for an unknown run', async () => {
    mocks.resolveExportDownload.mockRejectedValue(
      Object.assign(new Error('Export run not found'), {
        code: 'NOT_FOUND',
        status: 404,
      })
    );
    const response = await fetchApp('/admin/reports/export?runId=nope');
    expect(response.status).toBe(404);
    expect(await response.text()).toContain(
      'The requested page could not be found.'
    );
  });
});

describe('/admin/reports/schedules/new', () => {
  it('asks for the required fields with a 400', async () => {
    const response = await post('/admin/reports/schedules/new', { label: '' });
    expect(response.status).toBe(400);
    expect(await response.text()).toContain(
      'Label, export type, and schedule are required.'
    );
  });

  it('creates the schedule and returns to the reports', async () => {
    mocks.createScheduledExport.mockResolvedValue({ id: 'se2' });
    const response = await post('/admin/reports/schedules/new', {
      label: 'Daily',
      exportType: 'orders',
      schedule: 'daily',
    });
    expect(response.status).toBe(302);
    expect(response.headers.get('Location')).toBe('/admin/reports');
    expect(mocks.createScheduledExport).toHaveBeenCalled();
  });
});

describe('/admin/reviews', () => {
  it('shows pending reviews with status links and paging', async () => {
    const page = await html('/admin/reviews?page=2');
    expect(page).toContain('Linen shirt');
    expect(page).toContain('★★★★');
    expect(page).toContain('Pending (3)');
    expect(page).toContain('href="/admin/reviews?status=approved"');
    expect(page).toMatch(/aria-current="page"[^>]*>Pending \(3\)/);
    expect(page).toContain('name="intent" value="approve"');
  });

  it('moderates and returns to the same list', async () => {
    const response = await post('/admin/reviews?status=pending&page=2', {
      id: 'r1',
      intent: 'approve',
    });
    expect(response.status).toBe(302);
    expect(response.headers.get('Location')).toBe(
      '/admin/reviews?status=pending&page=2'
    );
    expect(mocks.moderateReview).toHaveBeenCalledWith('r1', {
      status: 'approved',
    });
  });

  it('re-renders with 400 when the form is invalid', async () => {
    const response = await post('/admin/reviews', { intent: 'approve' });
    expect(response.status).toBe(400);
    expect(mocks.moderateReview).not.toHaveBeenCalled();
  });
});

describe('/admin/back-in-stock', () => {
  it('keeps the search when switching status', async () => {
    const page = await html('/admin/back-in-stock?q=shirt&page=3');
    expect(page).toContain(
      'href="/admin/back-in-stock?q=shirt&amp;status=all"'
    );
    expect(page).toContain(
      '<input type="hidden" name="status" value="pending"'
    );
  });

  it('removes a subscription', async () => {
    const response = await post('/admin/back-in-stock', {
      intent: 'delete',
      id: 's1',
    });
    expect(response.status).toBe(302);
    expect(mocks.deleteSubscription).toHaveBeenCalledWith('s1');
  });
});

describe('/admin/wishlists', () => {
  it('lists the items', async () => {
    mocks.wishlists.mockResolvedValue({
      items: [
        {
          id: 'w1',
          productTitle: 'Linen shirt',
          variantId: 'v1',
          variantSku: 'LS-1',
          customer: { email: 'grace@example.com' },
          createdAt: new Date('2026-12-01T10:00:00Z'),
        },
      ],
      total: 1,
      page: 1,
    });
    const page = await html('/admin/wishlists');
    expect(page).toContain('grace@example.com');
    expect(page).toContain('Dec 1, 2026');
  });

  it('removes an item', async () => {
    const response = await post('/admin/wishlists?q=x', {
      intent: 'delete',
      id: 'w1',
    });
    expect(response.status).toBe(302);
    expect(response.headers.get('Location')).toBe('/admin/wishlists?q=x');
    expect(mocks.deleteWishlistItem).toHaveBeenCalledWith('w1');
  });
});
