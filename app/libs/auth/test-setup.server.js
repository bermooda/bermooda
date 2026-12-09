import { fn, mockModule } from '#/test/helpers/mock.js';

export const adminAuthTestState = { sessionImpl: fn() };
export const customerAuthTestState = { sessionImpl: fn() };

await mockModule('os', {
  networkInterfaces: fn(() => ({})),
});

await mockModule('bcryptjs', {
  default: {
    hash: fn(async (pw) => `hashed:${pw}`),
    compare: fn(async () => true),
  },
});

await mockModule('better-auth', {
  betterAuth: fn((cfg) => {
    const isAdmin = cfg?.basePath?.includes('admin');
    return {
      _cfg: cfg,
      api: {
        getSession: (...args) =>
          isAdmin
            ? adminAuthTestState.sessionImpl(...args)
            : customerAuthTestState.sessionImpl(...args),
      },
      handler: fn(),
    };
  }),
});

await mockModule('better-auth/adapters/prisma', {
  prismaAdapter: fn(() => ({})),
});

await mockModule('better-auth/plugins', {
  twoFactor: fn(() => ({})),
  admin: fn(() => ({})),
});

await mockModule('better-auth/api', {
  createAuthMiddleware: fn((fn) => fn),
});

await mockModule('#/libs/prisma.server.js', {
  default: {
    user: { findFirst: fn() },
    session: { findFirst: fn() },
    account: { findFirst: fn() },
  },
});

await mockModule('#/libs/rate-limit.server.js', {
  checkRateLimit: fn(() => null),
  rateLimitMiddleware: fn((policy) => {
    return async function rateLimitMiddlewareHandler(context, next) {
      const { checkRateLimit } = await import('#/libs/rate-limit.server.js');
      return checkRateLimit(context.request, policy) ?? next();
    };
  }),
});

await mockModule('#/utils/logger.server.js', {
  default: {
    info: fn(),
    error: fn(),
    warn: fn(),
    debug: fn(),
    child: fn(() => ({ info: fn(), error: fn() })),
  },
});

await mockModule('#/emails/job.server.js', {
  queuePasswordResetEmail: fn(),
  queueStaffInviteEmail: fn(),
  queueTwoFactorOtp: fn(),
  queueVerifyEmail: fn(),
  queueCustomerWelcomeEmail: fn(),
});

await mockModule('#/core/events/job.server.js', {
  queueEmit: fn(),
});

await mockModule('#/libs/config/index.js', {
  PLATFORM_NAME: 'bermooda',
  resolveDevPort: () => 3000,
  default: {
    baseUrl: 'http://localhost:3000',
    auth: {
      adminBasePath: '/admin/auth',
      adminCallbackUrl: '/admin/dashboard',
      adminCookiePrefix: 'bermooda_admin_',
      customerBasePath: '/account/auth',
      customerCallbackUrl: '/account',
      customerCookiePrefix: 'bermooda_customer_',
    },
    email: {
      fromNoReply: 'bermooda <noreply@example.com>',
    },
  },
});
