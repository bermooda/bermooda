import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { User } from '#/libs/db/schema/index.server.js';

import { db, resetDatabase } from '#/test/helpers/db.js';
import { fn, mockModule } from '#/test/helpers/mock.js';
import { insertRow } from '#/test/helpers/rows.js';

await mockModule(
  '#/core/api-keys/index.server.js',
  {
    validateApiKey: fn(async () => ({
      id: 'key-1',
      label: 'Test',
      scopes: ['admin'],
    })),
  },
  { actual: true }
);

const { fetchApp } = await import('#/test/helpers/router.js');

/** @param {string} id @param {string} role */
function patchRole(id, role) {
  return fetchApp(`/api/admin/v1/admin-users/${id}`, {
    method: 'PATCH',
    headers: { Authorization: 'Bearer berm_test' },
    json: { role },
  });
}

describe('PATCH /api/admin/v1/admin-users/:id', () => {
  beforeEach(resetDatabase);

  it('demotes an admin, but not the last one', async () => {
    const add = (name) =>
      insertRow(User, { email: `${name}@example.com`, name, role: 'admin' });
    const [ada, grace] = [await add('ada'), await add('grace')];

    expect((await patchRole(grace.id, 'staff')).status).toBe(200);

    const response = await patchRole(ada.id, 'staff');
    expect(response.status).toBe(409);
    expect((await response.json()).code).toBe('LAST_ADMIN');
    expect(
      (await db.query.user.findFirst({ where: { id: ada.id } })).role
    ).toBe('admin');
  });
});
