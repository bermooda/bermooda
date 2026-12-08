import { betterAuth } from 'better-auth';
import { prismaAdapter } from 'better-auth/adapters/prisma';
import { twoFactor } from 'better-auth/plugins';
import { redirectDocument } from 'react-router';
import { createContextKey } from 'remix/router';

import config, { PLATFORM_NAME } from '#/libs/config';
import logger from '#/utils/logger.server';
import {
  buildAuthAdvancedConfig,
  buildAuthLoggerConfig,
  buildLoginRedirectUrl,
  buildSocialProvidersConfig,
  createEmailPasswordConfig,
  createEmailVerificationConfig,
  createSocialCallbackRedirectHook,
  getTrustedOrigins,
  pickAuthUserContextFields,
} from '#/libs/auth/shared/index.server';
import prisma from '#/libs/prisma.server';
import { getBetterAuthProvider } from '#/libs/prisma/provider/index.server';
import { checkRateLimit } from '#/libs/rate-limit.server';
import {
  queuePasswordResetEmail,
  queueStaffInviteEmail,
  queueTwoFactorOtp,
} from '#/emails/job.server';

const ADMIN_AUTH_BASE_URL = config.baseUrl + config.auth.adminBasePath;

/**
 * Queue either a staff invite (set-password) or password-reset email.
 * Invited staff have no credential password yet.
 *
 * @param {{ user: { id: string, email: string, name?: string|null }, url: string }} args
 * @returns {Promise<'invite' | 'reset'>}
 */
export async function sendAdminPasswordResetOrInvite({ user, url }) {
  const account = await prisma.account.findFirst({
    where: { userId: user.id, providerId: 'credential' },
    select: { password: true },
  });

  if (!account?.password) {
    queueStaffInviteEmail(user.email, user.name, url);
    return 'invite';
  }

  queuePasswordResetEmail(user.email, user.name, url, {
    preferCustomerLocale: false,
  });
  return 'reset';
}

/**
 * Admin Better Auth instance
 * Handles authentication for staff/admin users via the User model.
 * Base path: /admin/auth
 * Cookie prefix: bermooda_admin_
 */
export const adminAuth = betterAuth({
  appName: PLATFORM_NAME,

  database: prismaAdapter(prisma, {
    provider: getBetterAuthProvider(),
  }),

  secret: process.env.BETTER_AUTH_SECRET,

  baseURL: ADMIN_AUTH_BASE_URL,
  basePath: config.auth.adminBasePath,
  trustedOrigins: getTrustedOrigins(),

  emailAndPassword: createEmailPasswordConfig({
    sendResetPassword: sendAdminPasswordResetOrInvite,
  }),

  emailVerification: createEmailVerificationConfig({
    preferCustomerLocale: false,
    buildVerificationUrl({ url }) {
      return `${url}admin/dashboard?welcome-message=true`;
    },
  }),

  user: {
    changeEmail: {
      enabled: true,
    },
    // `session.user.role` feeds the permission checks (`requirePermission`);
    // without it every admin was refused. Only the app sets it (`Role` in
    // schema.prisma; new users default to staff).
    additionalFields: {
      role: { type: ['admin', 'staff'], required: false, input: false },
    },
  },

  socialProviders: buildSocialProvidersConfig(),

  plugins: [
    twoFactor({
      // Email OTP is the admin second factor; skip TOTP QR on enable.
      skipVerificationOnEnable: true,
      otpOptions: {
        async sendOTP({ user, otp }) {
          queueTwoFactorOtp(user.email, user.name, otp);
        },
      },
    }),
  ],

  hooks: {
    after: createSocialCallbackRedirectHook(config.auth.adminCallbackUrl),
  },

  logger: buildAuthLoggerConfig(),

  telemetry: {
    enabled: false,
  },

  advanced: buildAuthAdvancedConfig(config.auth.adminCookiePrefix),
});

/**
 * Route handler for the admin Better Auth API (/admin/auth/*): passes the request
 * to Better Auth and returns its response.
 *
 * @param {{ request: Request }} context
 * @returns {Promise<Response>}
 */
export function adminAuthHandler({ request }) {
  return adminAuth.handler(request);
}

/**
 * Request context key for the signed-in admin, set by `adminAuthMiddleware`:
 * `{ id, email, name, emailVerified, createdAt, updatedAt, role,
 * twoFactorEnabled }`.
 * Read it with `context.get(adminAuthContext)`.
 */
export const adminAuthContext = createContextKey();

/**
 * Router middleware for admin-only routes. Applies the `auth` rate limit,
 * redirects to the admin login without a session, and stores the admin in
 * `adminAuthContext` before calling the handler.
 *
 * @param {import('remix/router').RequestContext} context
 * @param {import('remix/router').NextFunction} next
 * @returns {Promise<Response>}
 */
export async function adminAuthMiddleware(context, next) {
  const limited = checkRateLimit(context.request, 'auth');
  if (limited) return limited;

  let session;
  try {
    session = await authenticate(context.request);
  } catch (error) {
    if (error instanceof Response) return error;
    throw error;
  }

  context.set(adminAuthContext, {
    ...pickAuthUserContextFields(session.user),
    role: session.user.role,
    twoFactorEnabled: Boolean(session.user.twoFactorEnabled),
  });
  return next();
}

/**
 * Utility function to get authenticated admin user from Better Auth session
 * Use this in loaders/actions when you don't want to use middleware
 *
 * @param {Request} request - The incoming request
 * @returns {Promise<{user: object}>}
 * @throws {Response} Redirects to login if not authenticated. The redirect
 *   asks React Router for a document load: the sign-in page is a Remix page.
 */
export async function authenticate(request) {
  try {
    const session = await adminAuth.api.getSession({
      headers: request.headers,
    });

    if (!session || !session?.user) {
      throw redirectDocument(
        buildLoginRedirectUrl('/admin/login', request),
        302
      );
    }

    return session;
  } catch (error) {
    if (error instanceof Response) {
      throw error;
    }

    logger.error({ err: error }, 'Admin authentication error');
    throw redirectDocument('/admin/login', 302);
  }
}
