// app/core/rbac/index.test.server.js

import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { expectCalledWith, match } from '#/test/helpers/expect.js';
import { clearAllMocks, fn, mockModule } from '#/test/helpers/mock.js';

await mockModule('#/libs/prisma.server.js', {
  default: {
    rolePermission: {
      findMany: fn(),
      count: fn(),
      createMany: fn(),
    },
    user: {
      findMany: fn(),
      findUnique: fn(),
      create: fn(),
      update: fn(),
    },
    account: {
      create: fn(),
      findFirst: fn(),
    },
  },
});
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
const { default: prisma } = await import('#/libs/prisma.server.js');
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
  beforeEach(() => {
    clearAllMocks();
    __resetPermissionCache();
  });

  it('admin role has wildcard access', async () => {
    prisma.rolePermission.findMany.mockResolvedValue([]);
    expect(await hasPermission('admin', 'settings:manage')).toBe(true);
  });

  it('staff role is denied settings:manage by default', async () => {
    prisma.rolePermission.findMany.mockResolvedValue([]);
    expect(await hasPermission('staff', 'settings:manage')).toBe(false);
    expect(await hasPermission('staff', 'products:read')).toBe(true);
  });

  it('seedRolePermissions writes defaults when empty', async () => {
    prisma.rolePermission.count.mockResolvedValue(0);
    prisma.rolePermission.createMany.mockResolvedValue({ count: 1 });

    await seedRolePermissions();

    expect(prisma.rolePermission.createMany).toHaveBeenCalledTimes(1);
  });

  it('listRolePermissions returns sorted permissions by role', async () => {
    prisma.rolePermission.findMany.mockResolvedValue([]);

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

  it('listAdminUsers serializes createdAt', async () => {
    prisma.user.findMany.mockResolvedValue([
      {
        id: 'u1',
        email: 'admin@example.com',
        name: 'Admin',
        role: 'admin',
        createdAt: new Date('2026-01-01T00:00:00.000Z'),
        emailVerified: true,
      },
    ]);

    const users = await listAdminUsers();

    expect(users[0].createdAt).toBe('2026-01-01T00:00:00.000Z');
  });

  it('getAdminUser returns null when missing', async () => {
    prisma.user.findUnique.mockResolvedValue(null);
    expect(await getAdminUser('missing')).toBeNull();
  });

  it('createAdminStaffUser rejects duplicate email', async () => {
    prisma.user.findUnique.mockResolvedValue({ id: 'u1' });

    await expect(
      createAdminStaffUser({ email: 'staff@example.com' })
    ).rejects.toMatchObject({ code: 'EMAIL_TAKEN' });
  });

  it('createAdminStaffUser creates staff account', async () => {
    prisma.user.findUnique.mockResolvedValue(null);
    prisma.user.create.mockResolvedValue({
      id: 'u2',
      email: 'staff@example.com',
      name: 'staff@example.com',
      role: 'staff',
      createdAt: new Date('2026-01-02T00:00:00.000Z'),
      emailVerified: true,
      twoFactorEnabled: false,
    });
    adminAuth.api.requestPasswordReset.mockResolvedValue({ status: true });
    isAdminEmailReady.mockReturnValue(false);

    const result = await createAdminStaffUser({ email: 'staff@example.com' });

    expect(result.inviteEmailSent).toBe(true);
    expect(result.user.role).toBe('staff');
    expect(result.user.emailVerified).toBe(true);
    expectCalledWith(
      prisma.user.create,
      match.objectContaining({
        data: match.objectContaining({ twoFactorEnabled: false }),
      })
    );
    expect(prisma.account.create).not.toHaveBeenCalled();
    expect(adminAuth.api.requestPasswordReset).toHaveBeenCalledWith({
      body: {
        email: 'staff@example.com',
        redirectTo: 'http://localhost:3000/admin/reset-password',
      },
    });
  });

  it('createAdminStaffUser enables 2FA when email is ready', async () => {
    prisma.user.findUnique.mockResolvedValue(null);
    prisma.user.create.mockResolvedValue({
      id: 'u3',
      email: 'staff2@example.com',
      name: 'staff2@example.com',
      role: 'staff',
      createdAt: new Date('2026-01-02T00:00:00.000Z'),
      emailVerified: true,
      twoFactorEnabled: true,
    });
    adminAuth.api.requestPasswordReset.mockResolvedValue({ status: true });
    isAdminEmailReady.mockReturnValue(true);

    await createAdminStaffUser({ email: 'staff2@example.com' });

    expectCalledWith(
      prisma.user.create,
      match.objectContaining({
        data: match.objectContaining({ twoFactorEnabled: true }),
      })
    );
  });

  it('updateAdminUserRole returns 404 when user missing', async () => {
    prisma.user.findUnique.mockResolvedValue(null);

    await expect(updateAdminUserRole('missing', 'admin')).rejects.toMatchObject(
      { code: 'USER_NOT_FOUND', status: 404 }
    );
  });

  it('updateAdminUserRole updates role', async () => {
    prisma.user.findUnique.mockResolvedValue({ id: 'u1' });
    prisma.user.update.mockResolvedValue({
      id: 'u1',
      email: 'staff@example.com',
      name: 'Staff',
      role: 'admin',
      createdAt: new Date('2026-01-02T00:00:00.000Z'),
      emailVerified: true,
    });

    const user = await updateAdminUserRole('u1', 'admin');

    expect(user.role).toBe('admin');
    expectCalledWith(prisma.user.update, {
      where: { id: 'u1' },
      data: { role: 'admin' },
      select: match.any(Object),
    });
  });
});
