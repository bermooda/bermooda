// app/core/rbac/index.test.server.js

import { beforeEach, describe, it } from 'node:test';

import { eq } from 'drizzle-orm';
import { expect } from 'remix/assert';

import { isPostgres } from '#/libs/db/provider/index.server.js';
import {
  Account,
  RolePermission,
  User,
} from '#/libs/db/schema/index.server.js';

import { db, resetDatabase } from '#/test/helpers/db.js';
import { clearAllMocks, fn, mockModule } from '#/test/helpers/mock.js';
import { insertRow } from '#/test/helpers/rows.js';
await mockModule('#/libs/config/index.js', {
  default: {
    baseUrl: 'http://localhost:3000',
  },
});
await mockModule('#/libs/auth/admin/index.server.js', {
  adminAuth: {
    api: {
      requestPasswordReset: fn(),
    },
  },
});
await mockModule('#/core/auth/email-ready.server.js', {
  isAdminEmailReady: fn(() => false),
});

const { adminAuth } = await import('#/libs/auth/admin/index.server.js');
const { isAdminEmailReady } = await import('#/core/auth/email-ready.server.js');
const {
  __resetPermissionCache,
  createAdminStaffUser,
  getAdminUser,
  hasPermission,
  listAdminUsers,
  listRolePermissions,
  parseAdminRole,
  parseCreateAdminUserInput,
  seedRolePermissions,
  updateAdminUserRole,
} = await import('#/core/rbac/index.server.js');

describe('rbac', () => {
  beforeEach(async () => {
    await resetDatabase();
    clearAllMocks();
    __resetPermissionCache();
  });

  it('admin role has wildcard access', async () => {
    expect(await hasPermission('admin', 'settings:manage')).toBe(true);
  });

  it('staff role is denied settings:manage by default', async () => {
    expect(await hasPermission('staff', 'settings:manage')).toBe(false);
    expect(await hasPermission('staff', 'products:read')).toBe(true);
  });

  it('seedRolePermissions writes the staff defaults once', async () => {
    await seedRolePermissions();
    const seeded = await db.$count(RolePermission);
    await seedRolePermissions();

    expect(seeded).toBeGreaterThan(0);
    expect(await db.$count(RolePermission)).toBe(seeded);
    expect(
      await db.$count(RolePermission, eq(RolePermission.role, 'admin'))
    ).toBe(0);
    expect(await hasPermission('staff', 'products:read')).toBe(true);
  });

  it('stored permissions replace the defaults of their role', async () => {
    await insertRow(RolePermission, {
      role: 'staff',
      resource: 'settings',
      action: 'manage',
    });

    expect(await hasPermission('staff', 'settings:manage')).toBe(true);
    expect(await hasPermission('staff', 'products:read')).toBe(false);
  });

  it('listRolePermissions returns sorted permissions by role', async () => {
    const permissions = await listRolePermissions();

    expect(permissions.admin).toEqual(['*']);
    expect(permissions.staff).toContain('products:read');
    expect(permissions.staff).not.toContain('settings:manage');
  });

  it('parseAdminRole rejects invalid roles', () => {
    expect(() => parseAdminRole('owner')).toThrow(/Invalid admin role/);
    expect(parseAdminRole('staff')).toBe('staff');
  });

  it('parseCreateAdminUserInput validates email', () => {
    expect(() => parseCreateAdminUserInput({ email: '' })).toThrow(
      /Email is required/
    );
    expect(() => parseCreateAdminUserInput({ email: 'not-an-email' })).toThrow(
      /valid email/
    );
    expect(parseCreateAdminUserInput({ email: 'admin@example.com' })).toEqual({
      email: 'admin@example.com',
      name: null,
    });
  });

  it('listAdminUsers serializes createdAt, oldest first', async () => {
    await insertRow(User, {
      email: 'staff@example.com',
      name: 'Staff',
      createdAt: new Date('2026-01-02T00:00:00.000Z'),
    });
    await insertRow(User, {
      email: 'admin@example.com',
      name: 'Admin',
      role: 'admin',
      emailVerified: true,
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
    });

    const users = await listAdminUsers();

    expect(users.map((u) => u.email)).toEqual([
      'admin@example.com',
      'staff@example.com',
    ]);
    expect(users[0]).toMatchObject({
      role: 'admin',
      createdAt: '2026-01-01T00:00:00.000Z',
    });
  });

  it('getAdminUser returns null when missing', async () => {
    expect(await getAdminUser('missing')).toBeNull();
  });

  it('createAdminStaffUser rejects duplicate email', async () => {
    await insertRow(User, { email: 'staff@example.com', name: 'Staff' });

    await expect(
      createAdminStaffUser({ email: 'staff@example.com' })
    ).rejects.toMatchObject({ code: 'EMAIL_TAKEN' });
  });

  it('createAdminStaffUser creates a verified staff user and sends an invite', async () => {
    adminAuth.api.requestPasswordReset.mockResolvedValue({ status: true });
    isAdminEmailReady.mockReturnValue(false);

    const result = await createAdminStaffUser({ email: 'staff@example.com' });

    expect(result.inviteEmailSent).toBe(true);
    expect(result.user).toMatchObject({
      email: 'staff@example.com',
      name: 'staff@example.com',
      role: 'staff',
      emailVerified: true,
    });
    const stored = await db.query.user.findFirst({
      where: { email: 'staff@example.com' },
    });
    expect(stored?.twoFactorEnabled).toBe(false);
    expect(await db.$count(Account)).toBe(0);
    expect(adminAuth.api.requestPasswordReset).toHaveBeenCalledWith({
      body: {
        email: 'staff@example.com',
        redirectTo: 'http://localhost:3000/admin/reset-password',
      },
    });
  });

  it('createAdminStaffUser enables 2FA when email is ready', async () => {
    adminAuth.api.requestPasswordReset.mockResolvedValue({ status: true });
    isAdminEmailReady.mockReturnValue(true);

    await createAdminStaffUser({ email: 'staff2@example.com' });

    const stored = await db.query.user.findFirst({
      where: { email: 'staff2@example.com' },
    });
    expect(stored?.twoFactorEnabled).toBe(true);
  });

  it('updateAdminUserRole returns 404 when user missing', async () => {
    await expect(updateAdminUserRole('missing', 'admin')).rejects.toMatchObject(
      { code: 'USER_NOT_FOUND', status: 404 }
    );
  });

  it('updateAdminUserRole updates role', async () => {
    const staff = await insertRow(User, {
      email: 'staff@example.com',
      name: 'Staff',
    });

    const user = await updateAdminUserRole(staff.id, 'admin');

    expect(user).toMatchObject({ id: staff.id, role: 'admin' });
    expect(await getAdminUser(staff.id)).toMatchObject({ role: 'admin' });
  });

  /** @param {string} email @param {'admin' | 'staff'} role */
  const addUser = (email, role) =>
    insertRow(User, { email, name: email, role });

  it('updateAdminUserRole keeps the last admin', async () => {
    const ada = await addUser('ada@example.com', 'admin');
    const staff = await addUser('staff@example.com', 'staff');

    await expect(updateAdminUserRole(ada.id, 'staff')).rejects.toMatchObject({
      code: 'LAST_ADMIN',
      status: 409,
    });
    expect(await getAdminUser(ada.id)).toMatchObject({ role: 'admin' });

    // Saving a staff user as staff is no demotion.
    expect(await updateAdminUserRole(staff.id, 'staff')).toMatchObject({
      role: 'staff',
    });
  });

  it('updateAdminUserRole demotes one of several admins, touching no other', async () => {
    const updatedAt = new Date('2026-01-01T00:00:00.000Z');
    const ada = await insertRow(User, {
      email: 'ada@example.com',
      name: 'Ada',
      role: 'admin',
      updatedAt,
    });
    const grace = await addUser('grace@example.com', 'admin');

    await updateAdminUserRole(grace.id, 'staff');

    expect(await getAdminUser(grace.id)).toMatchObject({ role: 'staff' });
    const other = await db.query.user.findFirst({ where: { id: ada.id } });
    expect(other.role).toBe('admin');
    expect(other.updatedAt.toISOString()).toBe(updatedAt.toISOString());
  });

  // SQLite runs one writing transaction at a time.
  if (isPostgres()) {
    it('updateAdminUserRole keeps one admin when all are demoted at once', async () => {
      const admins = [];
      for (const name of ['ada', 'grace', 'joan']) {
        admins.push(await addUser(`${name}@example.com`, 'admin'));
      }

      await Promise.allSettled(
        admins.map(({ id }) => updateAdminUserRole(id, 'staff'))
      );

      expect(await db.$count(User, eq(User.role, 'admin'))).toBe(1);
    });
  }
});
