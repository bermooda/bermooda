import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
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
  Customer,
  CustomerAccount,
  CustomerSession,
  CustomerVerification,
} from '#/libs/db/schema/index.server.js';
import { checkRateLimit } from '#/libs/rate-limit.server.js';
import { queuePasswordResetEmail } from '#/emails/job.server.js';

/** @type {null | ((payload: { customerId: string, email: string, name?: string | null }) => void | Promise<void>)} */
let onCustomerRegistered = null;

/**
 * Wire domain side effects after customer registration (bootstrap).
 * @param {typeof onCustomerRegistered} fn
 * @returns {void}
 */
export function setOnCustomerRegistered(fn) {
  onCustomerRegistered = fn;
}

/**
 * @param {{ id: string, email: string, name?: string | null }} user
 * @returns {Promise<void>}
 */
export async function notifyCustomerRegistered(user) {
  if (!onCustomerRegistered) return;
  await onCustomerRegistered({
    customerId: user.id,
    email: user.email,
    name: user.name,
  });
}

const CUSTOMER_AUTH_BASE_URL = config.baseUrl + config.auth.customerBasePath;

/** The tables of the customer Better Auth models, by model name. */
export const customerAuthSchema = {
  Customer,
  CustomerSession,
  CustomerAccount,
  CustomerVerification,
};

/**
 * Customer Better Auth instance
 * Handles authentication for storefront customers via the Customer* model set.
 * Base path: /account/auth
 * Cookie prefix: bermooda_customer_
 *
 * Model mapping (via better-auth's modelName option):
 *   user         -> Customer
 *   session      -> CustomerSession
 *   account      -> CustomerAccount
 *   verification -> CustomerVerification
 */
export const customerAuth = betterAuth({
  appName: PLATFORM_NAME,

  database: drizzleAdapter(db, {
    provider: getBetterAuthProvider(),
    schema: customerAuthSchema,
  }),

  secret: process.env.BETTER_AUTH_SECRET,

  baseURL: CUSTOMER_AUTH_BASE_URL,
  basePath: config.auth.customerBasePath,
  trustedOrigins: getTrustedOrigins(),

  user: {
    modelName: 'Customer',
    changeEmail: {
      enabled: true,
    },
  },

  // Customer tables name the owner `customerId`; Better Auth calls it `userId`.
  session: {
    modelName: 'CustomerSession',
    fields: { userId: 'customerId' },
  },

  account: {
    modelName: 'CustomerAccount',
    fields: { userId: 'customerId' },
  },

  verification: {
    modelName: 'CustomerVerification',
  },

  databaseHooks: {
    user: {
      create: {
        async after(user) {
          await notifyCustomerRegistered(user);
        },
      },
    },
  },

  emailAndPassword: createEmailPasswordConfig({
    sendResetPassword({ user, url }) {
      queuePasswordResetEmail(user.email, user.name, url, {
        preferCustomerLocale: true,
      });
    },
  }),

  emailVerification: createEmailVerificationConfig({
    preferCustomerLocale: true,
    buildVerificationUrl({ url }) {
      return `${url}account?welcome-message=true`;
    },
  }),

  socialProviders: buildSocialProvidersConfig(),

  hooks: {
    after: createSocialCallbackRedirectHook(config.auth.customerCallbackUrl),
  },

  logger: buildAuthLoggerConfig(),

  telemetry: {
    enabled: false,
  },

  advanced: buildAuthAdvancedConfig(config.auth.customerCookiePrefix),
});

/**
 * Route handler for the customer Better Auth API (/account/auth/*): passes the request
 * to Better Auth and returns its response.
 *
 * @param {{ request: Request }} context
 * @returns {Promise<Response>}
 */
export function customerAuthHandler({ request }) {
  return customerAuth.handler(request);
}

/**
 * Request context key for the signed-in customer, set by
 * `customerAuthMiddleware`: `{ id, email, name, emailVerified, createdAt,
 * updatedAt }`. Read it with `context.get(customerAuthContext)`.
 */
export const customerAuthContext = createContextKey();

/**
 * Router middleware for customer account routes. Applies the `auth` rate
 * limit, redirects to `/account/login` without a session, and stores the
 * customer in `customerAuthContext` before calling the handler.
 *
 * @param {import('remix/router').RequestContext} context
 * @param {import('remix/router').NextFunction} next
 * @returns {Promise<Response>}
 */
export async function customerAuthMiddleware(context, next) {
  const limited = checkRateLimit(context.request, 'auth');
  if (limited) return limited;

  const session = await getCustomerSession(context.request);
  if (!session?.user) {
    return redirect(
      buildLoginRedirectUrl('/account/login', context.request),
      302
    );
  }

  context.set(customerAuthContext, pickAuthUserContextFields(session.user));
  return next();
}

/**
 * Utility function to get authenticated customer session
 * Returns null if not authenticated — useful for optional auth
 *
 * @param {Request} request - The incoming request
 * @returns {Promise<object | null>}
 */
export async function getCustomerSession(request) {
  try {
    const session = await customerAuth.api.getSession({
      headers: request.headers,
    });

    if (!session || !session?.user) {
      return null;
    }

    return session;
  } catch (error) {
    logger.error({ err: error }, 'Customer session error');
    return null;
  }
}
