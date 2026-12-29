import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { twoFactor } from 'better-auth/plugins';
import { redirect } from 'remix/response/redirect';
import { createContextKey } from 'remix/router';

import config, { PLATFORM_NAME } from '#/libs/config/index.js';
import logger from '#/utils/logger.server.js';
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
} from '#/libs/auth/shared/index.server.js';
import db from '#/libs/db/index.server.js';
import { getBetterAuthProvider } from '#/libs/db/provider/index.server.js';
import {
  Account,
  Session,
  TwoFactor,
  User,
  Verification,
} from '#/libs/db/schema/index.server.js';
import { checkRateLimit } from '#/libs/rate-limit.server.js';
import {
  queuePasswordResetEmail,
  queueStaffInviteEmail,
  queueTwoFactorOtp,
} from '#/emails/job.server.js';

const ADMIN_AUTH_BASE_URL = config.baseUrl + config.auth.adminBasePath;

/** The tables of the admin Better Auth models, by model name. */
export const adminAuthSchema = {
  user: User,
  session: Session,
  account: Account,
  verification: Verification,
  twoFactor: TwoFactor,
};

/**
 * Queue either a staff invite (set-password) or password-reset email.
 * Invited staff have no credential password yet.
 *
 * @param {{ user: { id: string, email: string, name?: string|null }, url: string }} args
 * @returns {Promise<'invite' | 'reset'>}
 */
export async function sendAdminPasswordResetOrInvite({ user, url }) {
  const account = await db.query.account.findFirst({
    where: { userId: user.id, providerId: 'credential' },
    columns: { password: true },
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

  database: drizzleAdapter(db, {
    provider: getBetterAuthProvider(),
    schema: adminAuthSchema,
  }),

  secret: process.env.BETTER_AUTH_SECRET,

  baseURL: ADMIN_AUTH_BASE_URL,
  basePath: config.auth.adminBasePath,
  trustedOrigins: getTrustedOrigins(),

  // Admin users are invited (`createAdminStaffUser`); nobody signs up, by
  // password or with Google.
  emailAndPassword: {
    ...createEmailPasswordConfig({
      sendResetPassword: sendAdminPasswordResetOrInvite,
    }),
    disableSignUp: true,
  },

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
    // `session.user.role` feeds the permission checks (`#/core/rbac`);
    // without it every admin was refused. Only the app sets it (`Role` in
    // `app/libs/db/schema/`; new users default to staff).
    additionalFields: {
      role: { type: ['admin', 'staff'], required: false, input: false },
    },
  },

  socialProviders: buildSocialProvidersConfig({ disableSignUp: true }),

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
 * Router middleware for admin-only routes. Applies the `admin` rate limit
 * (signed-in pages; sign-in itself has the stricter `auth` policy), redirects to the admin login without a session, and stores the admin in
 * `adminAuthContext` before calling the handler.
 *
 * @param {import('remix/router').RequestContext} context
 * @param {import('remix/router').NextFunction} next
 * @returns {Promise<Response>}
 */
export async function adminAuthMiddleware(context, next) {
  const limited = checkRateLimit(context.request, 'admin');
  if (limited) return limited;

  const session = await getAdminSession(context.request);
  if (!session) {
    return redirect(
      buildLoginRedirectUrl('/admin/login', context.request),
      302
    );
  }

  context.set(adminAuthContext, {
    ...pickAuthUserContextFields(session.user),
    role: session.user.role,
    twoFactorEnabled: Boolean(session.user.twoFactorEnabled),
  });
  return next();
}

/**
 * The admin's Better Auth session, or null without one. A failed lookup is
 * logged and counts as signed out.
 *
 * @param {Request} request
 * @returns {Promise<{ user: object } | null>}
 */
async function getAdminSession(request) {
  try {
    const session = await adminAuth.api.getSession({
      headers: request.headers,
    });
    return session?.user ? session : null;
  } catch (error) {
    logger.error({ err: error }, 'Admin authentication error');
    return null;
  }
}
