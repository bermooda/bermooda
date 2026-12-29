// The quote, subscription plan and inventory admin pages on Remix
// (Phase 5.5b).

import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { expectCalledWith, match } from '#/test/helpers/expect.js';
import { clearAllMocks, fn, mockModule } from '#/test/helpers/mock.js';

const mocks = {
  getSession: fn(),
  loadQuoteAdminIndexData: fn(),
  sendQuote: fn(),
  getQuote: fn(),
  createQuote: fn(),
  listCompanies: fn(),
  listVariantsForQuoteForm: fn(),
  loadSubscriptionPlanAdminData: fn(),
  getSubscriptionPlan: fn(),
  createSubscriptionPlan: fn(),
  updateSubscriptionPlan: fn(),
  ensureDefaultLocation: fn(),
  listRecentVariantsForInventory: fn(),
  listLocations: fn(),
  listInventoryLevelsForVariants: fn(),
  setInventoryLevelQuantity: fn(),
  createLocation: fn(),
  loggerError: fn(),
};

await mockModule(
  '#/core/b2b/index.server.js',
  {
    loadQuoteAdminIndexData: mocks.loadQuoteAdminIndexData,
    sendQuote: mocks.sendQuote,
    getQuote: mocks.getQuote,
    createQuote: mocks.createQuote,
    listCompanies: mocks.listCompanies,
    listVariantsForQuoteForm: mocks.listVariantsForQuoteForm,
  },
  { actual: true }
);
await mockModule('#/utils/logger.server.js', {
  default: {
    error: mocks.loggerError,
    warn: fn(),
    info: fn(),
    debug: fn(),
  },
});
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
  '#/core/inventory/index.server.js',
  {
    ensureDefaultLocation: mocks.ensureDefaultLocation,
    listRecentVariantsForInventory: mocks.listRecentVariantsForInventory,
    listLocations: mocks.listLocations,
    listInventoryLevelsForVariants: mocks.listInventoryLevelsForVariants,
    setInventoryLevelQuantity: mocks.setInventoryLevelQuantity,
    createLocation: mocks.createLocation,
  },
  { actual: true }
);
await mockModule(
  '#/core/subscriptions/index.server.js',
  {
    loadSubscriptionPlanAdminData: mocks.loadSubscriptionPlanAdminData,
    getSubscriptionPlan: mocks.getSubscriptionPlan,
    createSubscriptionPlan: mocks.createSubscriptionPlan,
    updateSubscriptionPlan: mocks.updateSubscriptionPlan,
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

const QUOTE = {
  id: 'q1',
  quoteNumber: 'Q-1001',
  status: 'draft',
  currency: 'USD',
  formattedTotal: '$84.00',
  lineCount: 1,
  company: { name: 'Acme' },
  lines: [
    {
      id: 'ql1',
      variantId: 'v1',
      quantity: 2,
      priceCents: 4200,
      titleSnapshot: 'Compiler',
      variant: { sku: 'CMP-1' },
    },
  ],
};

const PLAN = {
  id: 'sp1',
  name: 'Monthly beans',
  interval: 'month',
  intervalCount: 1,
  active: true,
  variant: { sku: 'BEAN-1' },
};

const VARIANT = {
  id: 'v1',
  sku: 'CMP-1',
  inventoryCount: 7,
  product: { title: 'Compiler' },
};

beforeEach(() => {
  clearAllMocks();
  mocks.getSession.mockResolvedValue({ user: ADMIN });
  mocks.loadQuoteAdminIndexData.mockResolvedValue({
    quotes: [
      QUOTE,
      { ...QUOTE, id: 'q2', quoteNumber: 'Q-1002', status: 'sent' },
    ],
    total: 2,
    page: 1,
    limit: 20,
  });
  mocks.getQuote.mockResolvedValue(QUOTE);
  mocks.listCompanies.mockResolvedValue({
    companies: [{ id: 'co1', name: 'Acme' }],
  });
  mocks.listVariantsForQuoteForm.mockResolvedValue([VARIANT]);
  mocks.loadSubscriptionPlanAdminData.mockResolvedValue({
    plans: [PLAN, { ...PLAN, id: 'sp2', name: 'Paused', active: false }],
    total: 2,
    page: 1,
    limit: 20,
  });
  mocks.getSubscriptionPlan.mockResolvedValue(PLAN);
  mocks.listRecentVariantsForInventory.mockResolvedValue([VARIANT]);
  mocks.listLocations.mockResolvedValue([
    { id: 'l1', name: 'Warehouse', code: 'main', isDefault: true },
    { id: 'l2', name: 'Shop', code: 'shop', isDefault: false },
  ]);
  mocks.listInventoryLevelsForVariants.mockResolvedValue({
    v1: [{ locationId: 'l1', quantity: 7 }],
  });
});

describe('the operations pages', () => {
  it('require an admin session', async () => {
    mocks.getSession.mockResolvedValue(null);
    for (const path of [
      '/admin/quotes',
      '/admin/quotes/new',
      '/admin/quotes/q1',
      '/admin/subscriptions',
      '/admin/subscriptions/new',
      '/admin/subscriptions/sp1',
      '/admin/inventory',
      '/admin/inventory/new',
    ]) {
      const response = await fetchApp(path);
      expect(response.status, path).toBe(302);
    }
  });
});

describe('the quote pages', () => {
  it('list quotes, with "Mark sent" on drafts only', async () => {
    const page = await html('/admin/quotes');
    expect(page).toMatch(
      /<tr[^>]*role="link"[^>]*data-href="\/admin\/quotes\/q1"/
    );
    expect(page.match(/name="intent" value="send-quote"/g)).toHaveLength(1);
    expect(page).toContain('href="/admin/companies"');
  });

  it('mark a draft sent from the list, back to the same page', async () => {
    const response = await post('/admin/quotes?page=2', {
      intent: 'send-quote',
      quoteId: 'q1',
    });
    expect(response.status).toBe(302);
    expect(response.headers.get('Location')).toBe('/admin/quotes?page=2');
    expect(mocks.sendQuote).toHaveBeenCalledWith('q1');
  });

  it('show a quote with its lines', async () => {
    const response = await fetchApp('/admin/quotes/q1');
    const page = await response.text();
    expect(page).toContain('<title>Q-1001 — Quotes</title>');
    expect(page).toContain('Compiler');
    expect(page).toContain('4200¢');
  });

  it('answer 404 for an unknown quote', async () => {
    mocks.getQuote.mockRejectedValue(
      Object.assign(new Error('Quote not found.'), { code: 'NOT_FOUND' })
    );
    const response = await fetchApp('/admin/quotes/nope');
    expect(response.status).toBe(404);
  });

  it('mark a quote sent and come back to it', async () => {
    const response = await post('/admin/quotes/q1', { intent: 'send-quote' });
    expect(response.status).toBe(302);
    expect(response.headers.get('Location')).toBe('/admin/quotes/q1');
  });

  it('show a domain error when sending fails', async () => {
    mocks.sendQuote.mockRejectedValue(
      Object.assign(new Error('Invalid quote status.'), {
        code: 'INVALID_QUOTE_STATUS',
      })
    );
    const response = await post('/admin/quotes/q1', { intent: 'send-quote' });
    expect(response.status).toBe(400);
    expect(await response.text()).toContain('Invalid quote status.');
  });

  it('create a quote and go to it', async () => {
    mocks.createQuote.mockResolvedValue({ id: 'q9' });
    const response = await post('/admin/quotes/new', {
      companyId: 'co1',
      variantId: 'v1',
      quantity: '2',
      priceCents: '4200',
      currency: 'USD',
    });
    expect(response.status).toBe(302);
    expect(response.headers.get('Location')).toBe('/admin/quotes/q9');
    expectCalledWith(
      mocks.createQuote,
      match.objectContaining({ companyId: 'co1' })
    );
  });

  it('hide an unexpected failure behind a message, logged', async () => {
    mocks.createQuote.mockRejectedValue(new Error('db down'));
    const response = await post('/admin/quotes/new', {
      companyId: 'co1',
      variantId: 'v1',
      quantity: '1',
      priceCents: '0',
      currency: 'USD',
    });
    expect(response.status).toBe(400);
    const page = await response.text();
    expect(page).toContain('Could not create quote.');
    expect(page).not.toContain('db down');
    expect(page).toContain('<title>New quote — Quotes</title>');
    expect(mocks.loggerError).toHaveBeenCalled();
  });
});

describe('the subscription plan pages', () => {
  it('list plans with their status', async () => {
    const page = await html('/admin/subscriptions');
    expect(page).toMatch(
      /<tr[^>]*role="link"[^>]*data-href="\/admin\/subscriptions\/sp1"/
    );
    expect(page).toContain('BEAN-1');
  });

  it('show the create form with the variants', async () => {
    const page = await html('/admin/subscriptions/new');
    expect(page).toContain('<title>New plan — Subscriptions</title>');
    expect(page).toContain('<option value="v1">');
    expect(page).not.toContain('name="active"');
  });

  it('show a validation error and keep the form', async () => {
    const response = await post('/admin/subscriptions/new', {
      name: '',
      interval: 'month',
      intervalCount: '1',
    });
    expect(response.status).toBe(400);
    expect(await response.text()).toContain('Plan name is required.');
    expect(mocks.createSubscriptionPlan).not.toHaveBeenCalled();
  });

  it('edit a plan and go back to the list', async () => {
    const page = await html('/admin/subscriptions/sp1');
    expect(page).toContain('<title>Monthly beans — Subscriptions</title>');
    expect(page).toMatch(/<input[^>]*name="active"[^>]*checked/);

    const response = await post('/admin/subscriptions/sp1', {
      name: 'Weekly beans',
      interval: 'week',
      intervalCount: '2',
    });
    expect(response.status).toBe(302);
    expect(response.headers.get('Location')).toBe('/admin/subscriptions');
    expectCalledWith(
      mocks.updateSubscriptionPlan,
      'sp1',
      match.objectContaining({ name: 'Weekly beans', active: false })
    );
  });

  it('answer 404 for an unknown plan', async () => {
    mocks.getSubscriptionPlan.mockRejectedValue(
      Object.assign(new Error('Plan not found.'), { code: 'NOT_FOUND' })
    );
    const response = await fetchApp('/admin/subscriptions/nope');
    expect(response.status).toBe(404);
  });
});

describe('the inventory pages', () => {
  it('show a level form only where the variant is stocked', async () => {
    const page = await html('/admin/inventory');
    expect(mocks.ensureDefaultLocation).toHaveBeenCalled();
    expect(page.match(/name="intent" value="update-level"/g)).toHaveLength(1);
    expect(page).toContain('aria-label="CMP-1 — Warehouse"');
  });

  it('save a level and come back', async () => {
    const response = await post('/admin/inventory', {
      intent: 'update-level',
      variantId: 'v1',
      locationId: 'l1',
      quantity: '12',
    });
    expect(response.status).toBe(302);
    expect(response.headers.get('Location')).toBe('/admin/inventory');
    expect(mocks.setInventoryLevelQuantity).toHaveBeenCalledWith(
      'v1',
      'l1',
      12
    );
  });

  it('refuse a negative quantity', async () => {
    const response = await post('/admin/inventory', {
      intent: 'update-level',
      variantId: 'v1',
      locationId: 'l1',
      quantity: '-1',
    });
    expect(response.status).toBe(400);
    expect(mocks.setInventoryLevelQuantity).not.toHaveBeenCalled();
  });

  it('create a location with a lower-case code', async () => {
    const response = await post('/admin/inventory/new', {
      name: 'Pop-up',
      code: ' POPUP ',
      allowsPickup: 'on',
    });
    expect(response.status).toBe(302);
    expect(response.headers.get('Location')).toBe('/admin/inventory');
    expect(mocks.createLocation).toHaveBeenCalledWith({
      name: 'Pop-up',
      code: 'popup',
      allowsPickup: true,
    });
  });

  it('report a taken code', async () => {
    mocks.createLocation.mockRejectedValue(
      Object.assign(new Error('Unique constraint failed'), { code: '23505' })
    );
    const response = await post('/admin/inventory/new', {
      name: 'Main',
      code: 'main',
    });
    expect(response.status).toBe(400);
    expect(await response.text()).toContain(
      'A record with that value already exists.'
    );
  });
});
