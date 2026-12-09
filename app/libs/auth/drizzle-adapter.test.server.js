// Runs Better Auth on the Drizzle adapter against the test database: sign-up,
// sign-in and session lookup for staff (User…) and customers (Customer…,
// with `userId` stored as `customerId`), as the app's instances map them.
import { beforeEach, describe, it } from 'node:test';

import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { twoFactor } from 'better-auth/plugins';
import { expect } from 'remix/assert';

import { getBetterAuthProvider } from '#/libs/db/provider/index.server.js';
import {
  Account,
  Customer,
  CustomerAccount,
  CustomerSession,
  CustomerVerification,
  Session,
  TwoFactor,
  User,
  Verification,
} from '#/libs/db/schema/index.server.js';

import { db, resetDatabase } from '#/test/helpers/db.js';

const common = {
  secret: 'test-secret-test-secret-test-secret',
  baseURL: 'http://localhost:3000',
  emailAndPassword: { enabled: true },
  telemetry: { enabled: false },
  logger: { disabled: true },
};

const staffAuth = betterAuth({
  ...common,
  basePath: '/admin/auth',
  database: drizzleAdapter(db, {
    provider: getBetterAuthProvider(),
    schema: {
      user: User,
      session: Session,
      account: Account,
      verification: Verification,
      twoFactor: TwoFactor,
    },
  }),
  user: {
    additionalFields: {
      role: { type: ['admin', 'staff'], required: false, input: false },
    },
  },
  plugins: [twoFactor({ skipVerificationOnEnable: true })],
});

const shopperAuth = betterAuth({
  ...common,
  basePath: '/account/auth',
  database: drizzleAdapter(db, {
    provider: getBetterAuthProvider(),
    schema: {
      Customer,
      CustomerSession,
      CustomerAccount,
      CustomerVerification,
    },
  }),
  user: { modelName: 'Customer' },
  session: { modelName: 'CustomerSession', fields: { userId: 'customerId' } },
  account: { modelName: 'CustomerAccount', fields: { userId: 'customerId' } },
  verification: { modelName: 'CustomerVerification' },
});

beforeEach(resetDatabase);

/**
 * @param {any} auth
 * @param {string} email
 */
async function signUpAndIn(auth, email) {
  await auth.api.signUpEmail({
    body: { email, password: 'correct horse battery', name: 'Tester' },
  });
  const signIn = await auth.api.signInEmail({
    body: { email, password: 'correct horse battery' },
    asResponse: true,
  });
  expect(signIn.status).toBe(200);
  const cookie = signIn.headers.get('set-cookie')?.split(';')[0] ?? '';
  return auth.api.getSession({ headers: new Headers({ cookie }) });
}

describe('Better Auth on Drizzle', () => {
  it('signs staff up and in, with the role default', async () => {
    const session = await signUpAndIn(staffAuth, 'staff@example.com');
    expect(session.user.email).toBe('staff@example.com');
    expect(session.user.role).toBe('staff');
    expect(session.user.emailVerified).toBe(false);
    expect(session.session.expiresAt instanceof Date).toBe(true);

    const account = await db.query.account.findFirst({
      where: { userId: session.user.id },
    });
    // better-auth 1.7 signs in only when accountId is the user's id.
    expect(account?.accountId).toBe(session.user.id);
  });

  it('refuses a wrong password', async () => {
    await staffAuth.api.signUpEmail({
      body: {
        email: 'staff@example.com',
        password: 'correct horse battery',
        name: 'Staff',
      },
    });
    const response = await staffAuth.api.signInEmail({
      body: { email: 'staff@example.com', password: 'wrong password!' },
      asResponse: true,
    });
    expect(response.status).toBe(401);
  });

  it('stores customer sessions under customerId', async () => {
    const session = await signUpAndIn(shopperAuth, 'shopper@example.com');
    expect(session.user.email).toBe('shopper@example.com');
    const stored = await db.query.customerSession.findMany({
      where: { customerId: session.user.id },
    });
    // One from sign-up (signed in automatically), one from sign-in.
    expect(stored.length).toBe(2);
    expect(await db.query.user.findMany()).toEqual([]);
  });
});
