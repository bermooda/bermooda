// Staff permissions on the signed-in admin pages: the real router, handlers,
// role permissions and database; only the session is given.

import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import {
  Customer,
  RolePermission,
  StoreCreditLedger,
  User,
} from '#/libs/db/schema/index.server.js';

import { db, resetDatabase } from '#/test/helpers/db.js';
import { mockModule } from '#/test/helpers/mock.js';
import {
  insertCustomer,
  insertOrder,
  insertRow,
  insertRows,
} from '#/test/helpers/rows.js';

/** @type {{ role?: string } | null} */
let session = null;

await mockModule(
  '#/libs/auth/admin/index.server.js',
  await (async (importOriginal) => {
    const original = await importOriginal();
    return {
      ...original,
      adminAuthMiddleware: (context, next) => {
        context.set(original.adminAuthContext, {
          id: 'u1',
          name: 'Ada Lovelace',
          email: 'ada@example.com',
          twoFactorEnabled: true,
          ...session,
        });
        return next();
      },
    };
  })(() => import('#/libs/auth/admin/index.server.js'))
);

const { fetchApp } = await import('#/test/helpers/router.js');
const { __resetPermissionCache } = await import('#/core/rbac/index.server.js');
const { routes } = await import('#/routes.js');
const { controllers } = await import('#/routes/admin/_signed-in-layout.js');
const { ADMIN_ACCESS, canOpen } = await import('#/ui/admin/access.js');
const { NAV_GROUPS, QUICK_ACTIONS } = await import('#/ui/admin/nav-config.js');
const { AdminShellKey, requireAccess } =
  await import('#/ui/admin/page.server.jsx');

/**
 * The staff rows shops stored when they first started, before the pages
 * checked them. Upgrades do not change them: do not edit this list.
 */
const STORED_STAFF_PERMISSIONS = [
  'dashboard:read reports:read products:read products:write categories:read',
  'categories:write pages:read pages:write menus:read menus:write',
  'reviews:read reviews:write orders:read orders:write customers:read',
  'customers:write customer-groups:read price-lists:read inventory:read',
  'inventory:write gift-cards:read loyalty:read loyalty:write marketing:read',
  'marketing:write channels:read channels:write discounts:read',
  'discounts:write returns:read returns:write shipments:read shipments:write',
  'media:read media:write plugins:read themes:read audit-log:read',
  'exports:read',
].flatMap((line) => line.split(' '));

/** @param {string[]} permissions the only ones staff has */
async function storeStaffPermissions(permissions) {
  await insertRows(
    RolePermission,
    permissions.map((permission) => {
      const [resource, action] = permission.split(':');
      return { role: 'staff', resource, action };
    })
  );
  __resetPermissionCache();
}

/** Every method and URL of the signed-in admin, `:params` filled in. */
const requests = controllers.flatMap(([node]) =>
  Object.values(node)
    .filter((leaf) => typeof leaf?.method === 'string')
    .map(({ method, pattern }) => ({
      node,
      method,
      path: String(pattern)
        .replace(/\(.*\)/, '')
        .replace(/:\w+/g, 'missing'),
    }))
);

/**
 * @param {string} path
 * @param {Record<string, string>} fields
 */
function post(path, fields = {}) {
  return fetchApp(path, { method: 'POST', body: new URLSearchParams(fields) });
}

/** Requests the user gets the 403 page on, as `METHOD path`. */
async function forbidden(candidates) {
  const refused = [];
  for (const { method, path } of candidates) {
    const response =
      method === 'POST' ? await post(path) : await fetchApp(path);
    if (response.status === 403) refused.push(`${method} ${path}`);
  }
  return refused;
}

/** `href`s of the links in the sidebar and command palette props. */
function navigation(page) {
  const hrefs = [...page.matchAll(/"href":"(\/admin\/[^"]*)"/g)];
  return [...new Set(hrefs.map(([, href]) => href))];
}

beforeEach(async () => {
  await resetDatabase();
  __resetPermissionCache();
  session = { role: 'staff' };
});

describe('ADMIN_ACCESS', () => {
  it('lists every signed-in admin page, and only those', () => {
    const pages = new Set(controllers.map(([node]) => node));
    for (const { node, path } of requests) {
      expect(ADMIN_ACCESS.has(node), path).toBe(true);
    }
    expect(ADMIN_ACCESS.size).toBe(pages.size);
    expect(ADMIN_ACCESS.has(undefined)).toBe(false);
  });

  it('covers every link of the navigation', () => {
    for (const { href } of [
      ...NAV_GROUPS.flatMap((group) => group.items),
      ...QUICK_ACTIONS,
    ]) {
      expect(canOpen(href, () => true)).toBe(true);
    }
    expect(canOpen('/admin/unknown', () => true)).toBe(false);
  });

  it('closes a page it does not list, to admins too', async () => {
    const shell = { can: () => true };
    const context = {
      method: 'GET',
      request: new Request('http://shop.test/', {
        headers: { Accept: 'application/json' },
      }),
      has: () => false,
      get: (key) => (key === AdminShellKey ? shell : undefined),
    };
    const response = await requireAccess({})(context, () => {
      throw new Error('reached the page');
    });
    expect(response.status).toBe(403);
  });
});

describe('signed-in admin pages', () => {
  it('refuse every request a role has no permission for', async () => {
    await storeStaffPermissions(['nothing:read']);
    const open = requests.filter(({ node }) => node === routes.admin.security);
    expect(open).toHaveLength(2);
    expect(await forbidden(requests)).toEqual(
      requests
        .filter(({ node }) => node !== routes.admin.security)
        .map(({ method, path }) => `${method} ${path}`)
    );
  });

  it('refuse a user without a known role', async () => {
    for (const role of [undefined, 'owner']) {
      session = { role };
      expect((await fetchApp('/admin/products')).status).toBe(403);
      expect((await fetchApp('/admin/security')).status).toBe(200);
    }
  });

  it('let an admin open everything', async () => {
    session = { role: 'admin' };
    const pages = requests.filter(({ method }) => method === 'GET');
    expect(await forbidden(pages)).toEqual([]);
  });

  for (const [name, setUp] of [
    ['the default permissions', async () => {}],
    [
      'the permissions existing shops have stored',
      () => storeStaffPermissions(STORED_STAFF_PERMISSIONS),
    ],
  ]) {
    it(`close only these to staff with ${name}`, async () => {
      await setUp();
      expect(await forbidden(requests)).toEqual([
        'POST /admin/reports',
        'GET /admin/reports/schedules/new',
        'POST /admin/reports/schedules/new',
        'GET /admin/customer-groups/new',
        'POST /admin/customer-groups/new',
        'POST /admin/customer-groups/missing',
        'GET /admin/price-lists/new',
        'POST /admin/price-lists/new',
        'POST /admin/price-lists/missing',
        'GET /admin/gift-cards/new',
        'POST /admin/gift-cards/new',
        'GET /admin/settings',
        'POST /admin/settings',
        'GET /admin/settings/users/new',
        'POST /admin/settings/users/new',
        'GET /admin/api-settings',
        'POST /admin/api-settings',
        'GET /admin/api-settings/keys/new',
        'POST /admin/api-settings/keys/new',
        'GET /admin/api-settings/webhooks/new',
        'POST /admin/api-settings/webhooks/new',
        'POST /admin/themes',
        'POST /admin/plugins',
        'POST /admin/plugins/missing',
      ]);
    });
  }

  it('check the pages below a plugin page', async () => {
    await storeStaffPermissions(['products:read']);
    expect(
      await forbidden([{ method: 'GET', path: '/admin/plugins/a/b' }])
    ).toHaveLength(1);
    expect(
      await forbidden([{ method: 'POST', path: '/admin/plugins/a/b' }])
    ).toHaveLength(1);
  });
});

describe('the 403 page', () => {
  it('renders in the shell, with the pages the role may open', async () => {
    const response = await fetchApp('/admin/settings');
    expect(response.status).toBe(403);
    const page = await response.text();
    expect(page).toContain('<title>No access to this page<');
    expect(page).toMatch(/<a[^>]*href="\/admin\/dashboard"[^>]*>Back to dash/);
    const links = navigation(page);
    expect(links).toContain('/admin/orders');
    expect(links).toContain('/admin/products/new');
    expect(links).not.toContain('/admin/settings');
    expect(links).not.toContain('/admin/api-settings');
  });

  it('leaves out navigation groups without pages', async () => {
    await storeStaffPermissions(['products:read']);
    const page = await (await fetchApp('/admin/dashboard')).text();
    expect(navigation(page)).toEqual([
      '/admin/products',
      '/admin/subscriptions',
    ]);
    expect(page).not.toContain('Configuration');
    expect(page).not.toContain('Back to dashboard');
  });

  it('is JSON for the customer picker', async () => {
    await storeStaffPermissions(['products:read']);
    const response = await fetchApp('/admin/customers/search?q=ada', {
      headers: { Accept: 'application/json' },
    });
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({
      error: 'No access to this page',
    });
  });
});

describe('pages a role may only view', () => {
  const NOTICE = 'Your role can view this page but not change it.';

  it('say so, and do not link to forms the role cannot open', async () => {
    const text = async (path) => (await fetchApp(path)).text();
    expect(await text('/admin/plugins')).toContain(NOTICE);
    expect(await text('/admin/price-lists')).not.toContain(
      '/admin/price-lists/new'
    );

    session = { role: 'admin' };
    expect(await text('/admin/plugins')).not.toContain(NOTICE);
    expect(await text('/admin/price-lists')).toContain(
      '/admin/price-lists/new'
    );
  });

  it('show no notice on pages without forms or with allowed ones', async () => {
    for (const path of ['/admin/dashboard', '/admin/products']) {
      expect(await (await fetchApp(path)).text()).not.toContain(NOTICE);
    }
  });

  it('show recent orders on the dashboard only with orders:read', async () => {
    await insertOrder({ orderNumber: 'ORD-777', email: 'shopper@example.com' });
    expect(await (await fetchApp('/admin/dashboard')).text()).toContain(
      'ORD-777'
    );
    await storeStaffPermissions(['dashboard:read']);
    const page = await (await fetchApp('/admin/dashboard')).text();
    expect(page).not.toContain('ORD-777');
    expect(page).not.toContain('/admin/orders');
  });

  it('show only the export controls the role may use', async () => {
    const page = await (await fetchApp('/admin/reports')).text();
    expect(page).toContain('/admin/reports/export?');
    expect(page).not.toContain('/admin/reports/schedules/new');

    await storeStaffPermissions(['reports:read']);
    expect(await (await fetchApp('/admin/reports')).text()).not.toContain(
      '/admin/reports/export?'
    );
    expect(
      (await fetchApp('/admin/reports/export?type=customers')).status
    ).toBe(403);
  });
});

describe('the customer page', () => {
  it('keeps store credit and erasure from staff', async () => {
    const customer = await insertCustomer({ email: 'shopper@example.com' });
    const path = `/admin/customers/${customer.id}`;

    const page = await (await fetchApp(path)).text();
    expect(page).toContain('value="export-data"');
    expect(page).not.toContain('value="erase-customer"');
    expect(page).not.toContain('value="issue-store-credit"');

    const credit = { intent: 'issue-store-credit', amountCents: '500' };
    expect((await post(path, credit)).status).toBe(403);
    expect((await post(path, { intent: 'erase-customer' })).status).toBe(403);
    expect(await db.$count(StoreCreditLedger)).toBe(0);
    expect(
      (await db.query.customer.findFirst({ where: { id: customer.id } })).email
    ).toBe('shopper@example.com');

    // Ordinary customer work stays open.
    const update = await post(path, {
      intent: 'update-customer',
      name: 'Grace',
    });
    expect(update.status).toBe(200);
    expect((await post(path, { intent: 'export-data' })).status).toBe(200);
  });

  it('needs exports:read for the data export', async () => {
    await storeStaffPermissions(['customers:read', 'customers:write']);
    const customer = await insertCustomer();
    const path = `/admin/customers/${customer.id}`;
    expect((await post(path, { intent: 'export-data' })).status).toBe(403);
    expect(await (await fetchApp(path)).text()).not.toContain('export-data');
  });

  it('lets an admin do all of it', async () => {
    session = { role: 'admin' };
    const customer = await insertCustomer({ email: 'shopper@example.com' });
    const path = `/admin/customers/${customer.id}`;
    const credit = { intent: 'issue-store-credit', amountCents: '500' };
    expect((await post(path, credit)).status).toBe(200);
    expect(await db.$count(StoreCreditLedger)).toBe(1);
    expect((await post(path, { intent: 'erase-customer' })).status).toBe(200);
    expect(
      await db.query.customer.findFirst({
        where: { email: 'shopper@example.com' },
      })
    ).toBeUndefined();
    expect(await db.$count(Customer)).toBe(1);
  });
});

describe('admin users', () => {
  it('keep their last admin, with the reason on the settings page', async () => {
    session = { role: 'admin' };
    const admin = await insertRow(User, {
      email: 'ada@example.com',
      name: 'Ada',
      role: 'admin',
    });
    const response = await post('/admin/settings', {
      intent: 'change-role',
      userId: admin.id,
      role: 'staff',
    });
    expect(response.status).toBe(400);
    expect(await response.text()).toContain('at least one admin');
    expect(
      (await db.query.user.findFirst({ where: { id: admin.id } })).role
    ).toBe('admin');
  });

  it('are invited: nobody signs up for the admin', async () => {
    const response = await fetchApp('/admin/auth/sign-up/email', {
      method: 'POST',
      json: {
        name: 'Mallory',
        email: 'mallory@example.com',
        password: 'long enough password',
      },
    });
    expect(response.status).toBe(400);
    expect(await db.$count(User)).toBe(0);
  });
});
