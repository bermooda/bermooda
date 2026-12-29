// app/core/gdpr/sign-in.test.server.js
// An erased customer's account cannot be opened again.

import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import {
  CustomerAccount,
  CustomerVerification,
} from '#/libs/db/schema/index.server.js';

import { db, resetDatabase } from '#/test/helpers/db.js';
import { fn, mockModule } from '#/test/helpers/mock.js';
import { insertCustomer, insertRow } from '#/test/helpers/rows.js';

const queuePasswordResetEmail = fn();
await mockModule(
  '#/emails/job.server.js',
  { queuePasswordResetEmail },
  { actual: true }
);
const { customerAuth } = await import('#/libs/auth/customer/index.server.js');
const { eraseCustomer } = await import('#/core/gdpr/index.server.js');

describe('sign-in after an erasure', () => {
  beforeEach(resetDatabase);

  it('refuses a password reset link sent before it', async () => {
    const customer = await insertCustomer({ emailVerified: true });
    await insertRow(CustomerAccount, {
      customerId: customer.id,
      accountId: customer.id,
      providerId: 'credential',
      password: 'hash',
    });
    await customerAuth.api.requestPasswordReset({
      body: { email: customer.email },
    });
    const [verification] = await db.query.customerVerification.findMany();
    const token = verification.identifier.replace('reset-password:', '');

    await eraseCustomer(customer.id);

    await expect(
      customerAuth.api.resetPassword({
        body: { token, newPassword: 'a-new-password-1' },
      })
    ).rejects.toMatchObject({ status: 'BAD_REQUEST' });
    expect(await db.$count(CustomerVerification)).toBe(0);
    expect(await db.$count(CustomerAccount)).toBe(0);
  });
});
