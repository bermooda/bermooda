// The admin detail pages for ids that do not exist, with nothing but the
// session mocked: the real loaders decide.

import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { resetDatabase } from '#/test/helpers/db.js';
import { mockModule } from '#/test/helpers/mock.js';

await mockModule(
  '#/libs/auth/admin/index.server.js',
  await (async (importOriginal) => {
    const original = await importOriginal();
    return {
      ...original,
      adminAuthMiddleware: (context, next) => {
        context.set(original.adminAuthContext, {
          id: 'u1',
          name: 'Ada',
          email: 'ada@example.com',
          role: 'admin',
        });
        return next();
      },
    };
  })(() => import('#/libs/auth/admin/index.server.js'))
);

const { fetchApp } = await import('#/test/helpers/router.js');

describe('admin detail pages', () => {
  beforeEach(resetDatabase);

  for (const path of [
    'categories/nope',
    'channels/nope',
    'collections/nope',
    'companies/nope',
    'customer-groups/nope',
    'customers/nope',
    'discounts/nope',
    'orders/nope',
    'orders/nope/documents',
    'pages/nope',
    'price-lists/nope',
    'products/nope',
    'products/nope/merchandising',
    'quotes/nope',
    'shipments/nope/documents',
    'subscriptions/nope',
  ]) {
    it(`answer 404 for /admin/${path}`, async () => {
      expect((await fetchApp(`/admin/${path}`)).status).toBe(404);
    });
  }
});
