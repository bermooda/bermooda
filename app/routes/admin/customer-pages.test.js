// The customer and pricing admin pages on Remix (Phase 5.4a): customers
// (with search), customer groups, companies, price lists, gift cards and
// discounts.

import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { expectCalledWith, match } from '#/test/helpers/expect.js';
import { clearAllMocks, fn, mockModule } from '#/test/helpers/mock.js';

const mocks = {
  getSession: fn(),
  slotBlocks: fn(),
  recordAdminAudit: fn(),
  listCustomers: fn(),
  countCustomersWithOrders: fn(),
  createCustomer: fn(),
  getCustomerAdminDetail: fn(),
  getCustomer: fn(),
  updateCustomer: fn(),
  exportCustomerData: fn(),
  updateCustomerConsent: fn(),
  listCustomerGroups: fn(),
  createCustomerGroup: fn(),
  getCustomerGroup: fn(),
  addCustomerToGroup: fn(),
  listPriceLists: fn(),
  createPriceList: fn(),
  loadCompanyAdminIndexData: fn(),
  getCompany: fn(),
  createCompany: fn(),
  issueGiftCard: fn(),
  listGiftCards: fn(),
  listDiscounts: fn(),
  getDiscount: fn(),
  deleteDiscount: fn(),
  toggleDiscountActive: fn(),
  updateDiscount: fn(),
  createDiscount: fn(),
};

await mockModule(
  '#/core/settings/index.server.js',
  {
    get: fn(async () => 'USD'),
    getEnabledCurrencies: fn(async () => ['USD', 'JPY']),
  },
  { actual: true }
);
await mockModule(
  '#/core/customers/index.server.js',
  {
    listCustomers: mocks.listCustomers,
    countCustomersWithOrders: mocks.countCustomersWithOrders,
    createCustomer: mocks.createCustomer,
    getCustomerAdminDetail: mocks.getCustomerAdminDetail,
    getCustomer: mocks.getCustomer,
    updateCustomer: mocks.updateCustomer,
  },
  { actual: true }
);
await mockModule(
  '#/core/gdpr/index.server.js',
  {
    getCustomerConsentSummary: fn(async () => ({
      consent: { analytics: true, marketing: false },
      erasedAt: null,
    })),
    exportCustomerData: mocks.exportCustomerData,
    updateCustomerConsent: mocks.updateCustomerConsent,
  },
  { actual: true }
);
await mockModule(
  '#/core/b2b/index.server.js',
  {
    loadCompanyAdminIndexData: mocks.loadCompanyAdminIndexData,
    getCompany: mocks.getCompany,
    createCompany: mocks.createCompany,
  },
  { actual: true }
);
await mockModule(
  '#/core/discounts/index.server.js',
  {
    listDiscounts: mocks.listDiscounts,
    getDiscount: mocks.getDiscount,
    deleteDiscount: mocks.deleteDiscount,
    toggleDiscountActive: mocks.toggleDiscountActive,
    updateDiscount: mocks.updateDiscount,
    createDiscount: mocks.createDiscount,
  },
  { actual: true }
);
await mockModule('#/utils/logger.server.js', {
  default: { error: fn(), warn: fn(), info: fn(), debug: fn() },
});
await mockModule(
  '#/core/audit/index.server.js',
  {
    recordAdminAudit: mocks.recordAdminAudit,
  },
  { actual: true }
);
await mockModule(
  '#/core/store-credit/index.server.js',
  {
    getCustomerStoreCreditSummary: fn(async () => ({ balance: 1500 })),
    listLedgerEntries: fn(async () => ({ entries: [], total: 0 })),
  },
  { actual: true }
);
await mockModule(
  '#/core/pricing/index.server.js',
  {
    listCustomerGroups: mocks.listCustomerGroups,
    createCustomerGroup: mocks.createCustomerGroup,
    getCustomerGroup: mocks.getCustomerGroup,
    addCustomerToGroup: mocks.addCustomerToGroup,
    listPriceLists: mocks.listPriceLists,
    createPriceList: mocks.createPriceList,
  },
  { actual: true }
);
await mockModule(
  '#/core/gift-cards/index.server.js',
  {
    issueGiftCard: mocks.issueGiftCard,
    listGiftCards: mocks.listGiftCards,
  },
  { actual: true }
);
await mockModule(
  '#/libs/alerting/index.server.js',
  {
    sendErrorAlert: fn(),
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
  '#/core/admin/slots/index.server.js',
  {
    getAdminSlotBlockComponents: mocks.slotBlocks,
  },
  { actual: true }
);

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

const CUSTOMER = {
  id: 'c1',
  email: 'grace@example.com',
  name: 'Grace Hopper',
  phone: null,
  preferredLocale: null,
  createdAt: new Date('2026-11-01T10:00:00Z'),
  addresses: [],
  orders: [
    {
      id: 'o1',
      orderNumber: 'BM-1001',
      status: 'paid',
      currency: 'USD',
      totalCents: 4200,
      createdAt: new Date('2026-12-01T10:00:00Z'),
    },
  ],
};

beforeEach(() => {
  clearAllMocks();
  mocks.getSession.mockResolvedValue({ user: ADMIN });
  mocks.slotBlocks.mockResolvedValue([]);
  mocks.listCustomers.mockResolvedValue({
    customers: [
      {
        ...CUSTOMER,
        _count: { orders: 1 },
      },
      {
        id: 'c2',
        email: 'alan@example.com',
        name: null,
        phone: null,
        createdAt: new Date('2026-11-02T10:00:00Z'),
        _count: { orders: 0 },
      },
    ],
    total: 2,
  });
  mocks.countCustomersWithOrders.mockResolvedValue(1);
  mocks.getCustomerAdminDetail.mockResolvedValue(CUSTOMER);
  mocks.listCustomerGroups.mockResolvedValue([
    {
      id: 'g1',
      name: 'Wholesale',
      handle: 'wholesale',
      _count: { members: 2, priceLists: 1 },
    },
    {
      id: 'g2',
      name: 'VIP',
      handle: 'vip',
      _count: { members: 0, priceLists: 0 },
    },
  ]);
  mocks.getCustomerGroup.mockResolvedValue({
    id: 'g1',
    name: 'Wholesale',
    handle: 'wholesale',
    _count: { members: 1, priceLists: 1 },
    members: [
      { id: 'm1', customerId: 'c1', customer: { email: 'grace@example.com' } },
    ],
  });
  mocks.listPriceLists.mockResolvedValue([]);
  mocks.loadCompanyAdminIndexData.mockResolvedValue({
    companies: [{ id: 'co1', name: 'Acme', taxId: 'DE1', netTermsDays: 30 }],
    total: 41,
    page: 2,
  });
  mocks.listGiftCards.mockResolvedValue({ giftCards: [], total: 0 });
  mocks.listDiscounts.mockResolvedValue({
    discounts: [
      {
        id: 'd1',
        code: 'SAVE10',
        type: 'percent',
        value: 10,
        active: true,
        usedCount: 3,
        maxUsesCount: null,
        expiresAt: null,
      },
    ],
    total: 1,
  });
});

describe('the customer pages', () => {
  it('require an admin session', async () => {
    mocks.getSession.mockResolvedValue(null);
    for (const path of ['/admin/customers', '/admin/customers/search?q=a']) {
      const response = await fetchApp(path);
      expect(response.status).toBe(302);
      expect(response.headers.get('Location')).toBe('/admin/login');
    }
  });

  it('list customers with stats, rows that link and a kept search', async () => {
    const page = await html('/admin/customers?q=grace');
    expect(mocks.listCustomers).toHaveBeenCalledWith({
      page: 1,
      limit: 20,
      q: 'grace',
      includeOrderCount: true,
    });
    expect(mocks.countCustomersWithOrders).toHaveBeenCalledWith('grace');
    expect(page).toContain('data-href="/admin/customers/c1"');
    expect(page).toContain('Grace Hopper');
    expect(page).toContain('value="grace"');
  });

  it('answer the member pickers with JSON, leaving out members', async () => {
    const response = await fetchApp(
      '/admin/customers/search?q=a&limit=5&exclude=c1'
    );
    expect(response.headers.get('Content-Type')).toContain('application/json');
    expect(await response.json()).toEqual({
      customers: [{ id: 'c2', email: 'alan@example.com', name: null }],
    });
    expect(mocks.listCustomers).toHaveBeenCalledWith({
      page: 1,
      limit: 6,
      q: 'a',
    });
  });

  it('re-render the new customer form with the error', async () => {
    const response = await post('/admin/customers/new', { email: '' });
    expect(response.status).toBe(400);
    expect(await response.text()).toContain('Email is required.');
    expect(mocks.createCustomer).not.toHaveBeenCalled();
  });

  it('go to the new customer', async () => {
    mocks.createCustomer.mockResolvedValue({ id: 'c9' });
    const response = await post('/admin/customers/new', {
      email: 'new@example.com',
      name: 'New',
    });
    expect(response.status).toBe(302);
    expect(response.headers.get('Location')).toBe('/admin/customers/c9');
  });

  it('answer 404 for an unknown customer', async () => {
    mocks.getCustomerAdminDetail.mockResolvedValue(null);
    const response = await fetchApp('/admin/customers/nope');
    expect(response.status).toBe(404);
  });

  it('show a customer with plugin blocks and order links', async () => {
    const page = await html('/admin/customers/c1');
    expectCalledWith(
      mocks.slotBlocks,
      'customer.detail',
      match.objectContaining({
        customer: match.objectContaining({ id: 'c1' }),
      })
    );
    expect(page).toContain('Grace Hopper');
    expect(page).toMatch(/href="\/admin\/orders\/o1"/);
    expect(page).not.toMatch(
      /href="\/admin\/orders\/o1"[^>]*data-rmx-document/
    );
    // The data export is a download, so its form loads as a document.
    expect(page).toMatch(/<form method="post" data-rmx-document="">/);
  });

  it('save the profile, audit it and confirm', async () => {
    mocks.getCustomer.mockResolvedValue({
      name: 'Grace Hopper',
      phone: null,
      preferredLocale: null,
    });
    const response = await post('/admin/customers/c1', {
      intent: 'update-customer',
      name: 'Grace B. Hopper',
      phone: '',
    });
    expect(response.status).toBe(200);
    expect(mocks.updateCustomer).toHaveBeenCalledWith('c1', {
      name: 'Grace B. Hopper',
      phone: null,
      preferredLocale: null,
    });
    expectCalledWith(
      mocks.recordAdminAudit,
      match.objectContaining({
        user: ADMIN,
        action: 'customer.updated',
        entityId: 'c1',
      })
    );
    expect(await response.text()).toContain('bg-success/10');
  });

  it('download the data export', async () => {
    mocks.exportCustomerData.mockResolvedValue({ email: 'grace@example.com' });
    const response = await post('/admin/customers/c1', {
      intent: 'export-data',
    });
    expect(response.headers.get('Content-Disposition')).toBe(
      'attachment; filename="customer-c1-export.json"'
    );
    expect(await response.json()).toEqual({ email: 'grace@example.com' });
  });

  it('show an unexpected failure as a form error, not a 500', async () => {
    mocks.updateCustomerConsent.mockRejectedValue(new Error('db down'));
    const response = await post('/admin/customers/c1', {
      intent: 'update-consent',
    });
    expect(response.status).toBe(400);
    expect(await response.text()).toContain('Admin customer update failed');
  });
});

describe('the customer group pages', () => {
  it('filter the list by name or handle', async () => {
    const page = await html('/admin/customer-groups?q=WHOLE');
    expect(page).toContain('Wholesale');
    expect(page).not.toContain('>VIP<');
    expect(page).toContain('data-href="/admin/customer-groups/g1"');
  });

  it('create a group with a lower-case handle', async () => {
    const response = await post('/admin/customer-groups/new', {
      name: 'Retail',
      handle: 'Retail',
    });
    expect(response.status).toBe(302);
    expect(response.headers.get('Location')).toBe('/admin/customer-groups');
    expect(mocks.createCustomerGroup).toHaveBeenCalledWith({
      name: 'Retail',
      handle: 'retail',
    });
  });

  it('add a member and hand the picker the current members', async () => {
    const response = await post('/admin/customer-groups/g1', {
      intent: 'add-member',
      customerId: 'c2',
    });
    expect(response.status).toBe(200);
    expect(mocks.addCustomerToGroup).toHaveBeenCalledWith('g1', 'c2');
    const page = await response.text();
    expect(page).toContain('CustomerPicker');
    expect(page).toContain('"excludeIds":["c1"]');
  });

  it('require a customer', async () => {
    const response = await post('/admin/customer-groups/g1', {
      intent: 'add-member',
    });
    expect(response.status).toBe(400);
    expect(await response.text()).toContain('Customer is required.');
  });
});

describe('the company pages', () => {
  it('list companies, paging with the search kept', async () => {
    const page = await html('/admin/companies?q=ac&page=2');
    expect(mocks.loadCompanyAdminIndexData).toHaveBeenCalledWith({
      page: 2,
      limit: 20,
      q: 'ac',
    });
    expect(page).toContain('data-href="/admin/companies/co1"');
    // The quotes page is on Remix too, so its link is a plain one.
    expect(page).toMatch(/<a href="\/admin\/quotes"[^>]*>/);
    expect(page).not.toMatch(/href="\/admin\/quotes"[^>]*data-rmx-document/);
    expect(page).toMatch(/<input type="hidden" name="q" value="ac"/);
  });

  it('answer 404 for an unknown company', async () => {
    mocks.getCompany.mockRejectedValue(
      Object.assign(new Error('Not found'), { code: 'NOT_FOUND' })
    );
    const response = await fetchApp('/admin/companies/nope');
    expect(response.status).toBe(404);
  });
});

describe('the price list pages', () => {
  it('require a name and currency', async () => {
    const response = await post('/admin/price-lists/new', {
      name: '',
      currency: '',
    });
    expect(response.status).toBe(400);
    expect(await response.text()).toContain('Name and currency are required.');
  });

  it('create a price list for a group', async () => {
    const response = await post('/admin/price-lists/new', {
      name: 'Wholesale EUR',
      currency: 'eur',
      customerGroupId: 'g1',
      priority: '5',
    });
    expect(response.status).toBe(302);
    expect(mocks.createPriceList).toHaveBeenCalledWith({
      name: 'Wholesale EUR',
      currency: 'EUR',
      customerGroupId: 'g1',
      priority: 5,
      active: true,
    });
  });
});

describe('the gift card pages', () => {
  it('give the amount island each currency step', async () => {
    const page = await html('/admin/gift-cards/new');
    expect(page).toContain('GiftCardAmountFields');
    expect(page).toContain('"steps":{"USD":"0.01","JPY":"1"}');
  });

  it('convert the decimal balance to cents', async () => {
    mocks.issueGiftCard.mockResolvedValue({ id: 'gc1' });
    const response = await post('/admin/gift-cards/new', {
      balance: '25.50',
      currency: 'USD',
    });
    expect(response.status).toBe(302);
    expect(response.headers.get('Location')).toBe('/admin/gift-cards');
    expectCalledWith(
      mocks.issueGiftCard,
      match.objectContaining({ balanceCents: 2550, currency: 'USD' })
    );
  });

  it('reject sub-unit amounts in zero-decimal currencies', async () => {
    const response = await post('/admin/gift-cards/new', {
      balance: '10.50',
      currency: 'JPY',
    });
    expect(response.status).toBe(400);
    expect(await response.text()).toContain(
      'Balance must be a whole amount in JPY.'
    );
    expect(mocks.issueGiftCard).not.toHaveBeenCalled();
  });
});

describe('the discount pages', () => {
  it('list discounts newest first, with the search', async () => {
    const page = await html('/admin/discounts?q=SAVE');
    expect(mocks.listDiscounts).toHaveBeenCalledWith({
      page: 1,
      limit: 20,
      orderBy: { createdAt: 'desc' },
      q: 'SAVE',
    });
    expect(page).toContain('data-href="/admin/discounts/d1"');
    expect(page).toContain('10%');
    // The delete island's icon is serialized with its props.
    expect(page).toContain('"type":"path"');
  });

  it('toggle and delete, back to the same list', async () => {
    let response = await post('/admin/discounts?q=SAVE', {
      intent: 'toggle-active',
      id: 'd1',
    });
    expect(response.status).toBe(302);
    expect(response.headers.get('Location')).toBe('/admin/discounts?q=SAVE');
    expect(mocks.toggleDiscountActive).toHaveBeenCalledWith('d1');

    response = await post('/admin/discounts', { intent: 'delete', id: 'd1' });
    expect(response.status).toBe(302);
    expect(mocks.deleteDiscount).toHaveBeenCalledWith('d1');
  });

  it('re-render the list when an action fails', async () => {
    const response = await post('/admin/discounts', { intent: 'delete' });
    expect(response.status).toBe(400);
    expect(mocks.deleteDiscount).not.toHaveBeenCalled();
  });

  it('report a duplicate code on save', async () => {
    mocks.getDiscount.mockResolvedValue({
      id: 'd1',
      code: 'SAVE10',
      type: 'fixed',
      value: 500,
      currency: 'USD',
      active: true,
    });
    mocks.updateDiscount.mockRejectedValue(
      Object.assign(new Error('Unique'), { code: '23505' })
    );
    const response = await post('/admin/discounts/d1', {
      code: 'SAVE10',
      type: 'fixed',
      value: '500',
      currency: 'USD',
      active: 'true',
    });
    expect(response.status).toBe(400);
    const page = await response.text();
    expect(page).toContain('A discount with that code already exists.');
    expect(page).toContain('DiscountTypeFields');
  });

  it('delete from the editor, back to the list', async () => {
    const response = await post('/admin/discounts/d1', { intent: 'delete' });
    expect(response.status).toBe(302);
    expect(response.headers.get('Location')).toBe('/admin/discounts');
  });

  it('go to the created discount', async () => {
    mocks.createDiscount.mockResolvedValue({ id: 'd7' });
    const response = await post('/admin/discounts/new', {
      code: 'NEW5',
      type: 'percent',
      value: '5',
    });
    expect(response.status).toBe(302);
    expect(response.headers.get('Location')).toBe('/admin/discounts/d7');
  });
});
