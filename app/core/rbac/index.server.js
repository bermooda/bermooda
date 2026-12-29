// app/core/rbac/index.server.js
// Granular role-based access control for admin users and API keys.

import { eq, sql } from 'drizzle-orm';

import config from '#/libs/config/index.js';
import { isValidEmail, normalizeEmail } from '#/utils/email.js';
import { adminAuth } from '#/libs/auth/admin/index.server.js';
import db from '#/libs/db/index.server.js';
import { DEFAULT_MAX_LIST_RESULTS } from '#/libs/db/pagination/index.server.js';
import { RolePermission, User } from '#/libs/db/schema/index.server.js';
import { isAdminEmailReady } from '#/core/auth/email-ready.server.js';
import {
  ADMIN_ROLES,
  ADMIN_WILDCARD,
  DEFAULT_ROLE_PERMISSIONS,
} from '#/core/rbac/defaults.js';

export {
  ADMIN_ROLES,
  ADMIN_WILDCARD,
  DEFAULT_ROLE_PERMISSIONS,
  SETTINGS_MANAGE_PERMISSION,
} from '#/core/rbac/defaults.js';

/** @typedef {'read' | 'write' | 'delete' | 'manage'} PermissionAction */

const CACHE_TTL_MS = 60_000;

let _permissionCache = null;
let _cacheLoadedAt = 0;

function permissionKey(resource, action) {
  return `${resource}:${action}`;
}

function parsePermission(permission) {
  const [resource, action] = permission.split(':');
  if (!resource || !action) {
    throw new Error(`Invalid permission "${permission}"`);
  }
  return { resource, action };
}

function serializeAdminUser(user) {
  return {
    ...user,
    createdAt: user.createdAt?.toISOString?.() ?? user.createdAt,
  };
}

async function loadRolePermissions() {
  const now = Date.now();
  if (_permissionCache && now - _cacheLoadedAt < CACHE_TTL_MS) {
    return _permissionCache;
  }

  const rows = await db.query.rolePermission.findMany();
  const map = { admin: new Set(), staff: new Set() };

  for (const row of rows) {
    if (!map[row.role]) map[row.role] = new Set();
    map[row.role].add(permissionKey(row.resource, row.action));
  }

  for (const [role, permissions] of Object.entries(DEFAULT_ROLE_PERMISSIONS)) {
    if (!map[role] || map[role].size === 0) {
      map[role] = new Set(permissions);
    }
  }

  _permissionCache = map;
  _cacheLoadedAt = now;
  return map;
}

/**
 * Validate an admin role string.
 *
 * @param {unknown} role
 * @returns {string}
 */
export function parseAdminRole(role) {
  const value = role?.toString().trim();
  if (!value || !ADMIN_ROLES.includes(value)) {
    throw Object.assign(new Error('Invalid admin role'), {
      code: 'ROLE_INVALID',
    });
  }
  return value;
}

/**
 * Seed default role permissions when the table is empty.
 */
export async function seedRolePermissions() {
  const count = await db.$count(RolePermission);
  if (count > 0) return;

  const rows = [];
  for (const [role, permissions] of Object.entries(DEFAULT_ROLE_PERMISSIONS)) {
    if (role === 'admin') continue;
    for (const permission of permissions) {
      const { resource, action } = parsePermission(permission);
      rows.push({ role, resource, action });
    }
  }

  if (rows.length > 0) {
    await db.insert(RolePermission).values(rows);
  }

  _permissionCache = null;
}

/**
 * List default and persisted permissions grouped by role.
 *
 * @returns {Promise<Record<string, string[]>>}
 */
export async function listRolePermissions() {
  const map = await loadRolePermissions();
  return Object.fromEntries(
    Object.entries(map).map(([role, permissions]) => [
      role,
      [...permissions].sort(),
    ])
  );
}

/**
 * Load what a role may do, to check several permissions at once. An unknown
 * role may do nothing.
 *
 * @param {string} role
 * @returns {Promise<(permission: string) => boolean>} e.g. `can('products:write')`
 */
export async function getPermissionCheck(role) {
  const map = await loadRolePermissions();
  const roleSet = map[role] ?? new Set();
  return (permission) => roleSet.has(ADMIN_WILDCARD) || roleSet.has(permission);
}

/**
 * Check whether a role has the given permission.
 *
 * @param {string} role
 * @param {string} permission - e.g. "products:write"
 */
export async function hasPermission(role, permission) {
  const can = await getPermissionCheck(role);
  return can(permission);
}

/**
 * Assert permission or throw a structured error suitable for routes.
 *
 * @param {{ role: string }} user
 * @param {string} permission
 */
export async function requirePermission(user, permission) {
  const allowed = await hasPermission(user.role, permission);
  if (!allowed) {
    const err = new Error('Forbidden');
    err.status = 403;
    err.code = 'FORBIDDEN';
    throw err;
  }
}

/**
 * List admin/staff users for the settings page and admin API.
 *
 * @returns {Promise<object[]>}
 */
export async function listAdminUsers() {
  const users = await db.query.user.findMany({
    orderBy: { createdAt: 'asc' },
    limit: DEFAULT_MAX_LIST_RESULTS,
    columns: {
      id: true,
      email: true,
      name: true,
      role: true,
      createdAt: true,
      emailVerified: true,
    },
  });

  return users.map(serializeAdminUser);
}

/**
 * Get a single admin/staff user by id.
 *
 * @param {string} id
 * @returns {Promise<object|null>}
 */
export async function getAdminUser(id) {
  const user = await db.query.user.findFirst({
    where: { id },
    columns: {
      id: true,
      email: true,
      name: true,
      role: true,
      createdAt: true,
      emailVerified: true,
    },
  });

  return user ? serializeAdminUser(user) : null;
}

/**
 * Parse create-admin-user input from forms or API payloads.
 *
 * @param {object} input
 * @returns {{ email: string, name: string|null }}
 */
export function parseCreateAdminUserInput(input = {}) {
  const email = normalizeEmail(input.email);
  const name = input.name?.toString().trim() || null;

  if (!email) {
    throw Object.assign(new Error('Email is required'), {
      code: 'EMAIL_REQUIRED',
    });
  }

  if (!isValidEmail(email)) {
    throw Object.assign(new Error('Enter a valid email address'), {
      code: 'EMAIL_INVALID',
    });
  }

  return { email, name };
}

/**
 * Create a new staff admin user and email a link to set their password.
 *
 * Uses better-auth's password-reset flow so the invitee creates their own
 * password (no temporary credential is assigned).
 *
 * @param {{ email: string, name?: string|null }} input
 * @returns {Promise<{ user: object, inviteEmailSent: boolean }>}
 */
export async function createAdminStaffUser(input) {
  const { email, name } = parseCreateAdminUserInput(input);

  const existing = await db.query.user.findFirst({ where: { email } });
  if (existing) {
    throw Object.assign(new Error('A user with that email already exists'), {
      code: 'EMAIL_TAKEN',
    });
  }

  const [user] = await db
    .insert(User)
    .values({
      email,
      name: name || email,
      role: 'staff',
      // Admin-issued invite proves mailbox ownership for sign-in.
      emailVerified: true,
      // Auto-enable 2FA for new staff only once email delivery works.
      twoFactorEnabled: isAdminEmailReady(),
    })
    .returning({
      id: User.id,
      email: User.email,
      name: User.name,
      role: User.role,
      createdAt: User.createdAt,
      emailVerified: User.emailVerified,
      twoFactorEnabled: User.twoFactorEnabled,
    });

  await adminAuth.api.requestPasswordReset({
    body: {
      email,
      redirectTo: `${config.baseUrl}/admin/reset-password`,
    },
  });

  return {
    user: serializeAdminUser(user),
    inviteEmailSent: true,
  };
}

/**
 * Update an admin/staff user's role. The last admin stays one: without an
 * admin nobody could manage users or settings any more.
 *
 * @param {string} userId
 * @param {unknown} role
 * @returns {Promise<object>}
 */
export async function updateAdminUserRole(userId, role) {
  if (!userId?.toString().trim()) {
    throw Object.assign(new Error('userId is required'), {
      code: 'USER_ID_REQUIRED',
    });
  }

  const nextRole = parseAdminRole(role);
  const existing = await db.query.user.findFirst({
    where: { id: userId },
    columns: { id: true },
  });

  if (!existing) {
    throw Object.assign(new Error('Admin user not found'), {
      code: 'USER_NOT_FOUND',
      status: 404,
    });
  }

  const user = await db.transaction(async (tx) => {
    if (nextRole !== 'admin') {
      // Rewriting every admin row locks them until commit, so two admins
      // demoted at the same time cannot both count the other as remaining.
      const admins = await tx
        .update(User)
        .set({ role: 'admin', updatedAt: sql`${User.updatedAt}` })
        .where(eq(User.role, 'admin'))
        .returning({ id: User.id });
      if (admins.length === 1 && admins[0].id === userId) {
        throw Object.assign(
          new Error('The shop needs at least one admin. Add another first.'),
          { code: 'LAST_ADMIN', status: 409 }
        );
      }
    }

    const [updated] = await tx
      .update(User)
      .set({ role: nextRole })
      .where(eq(User.id, userId))
      .returning({
        id: User.id,
        email: User.email,
        name: User.name,
        role: User.role,
        createdAt: User.createdAt,
        emailVerified: User.emailVerified,
      });
    return updated;
  });

  return serializeAdminUser(user);
}

/** Test-only reset. */
export function __resetPermissionCache() {
  _permissionCache = null;
  _cacheLoadedAt = 0;
}
