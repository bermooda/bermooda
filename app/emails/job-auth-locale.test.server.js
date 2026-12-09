import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { resetDatabase } from '#/test/helpers/db.js';
import { expectCalledWith, match } from '#/test/helpers/expect.js';
import {
  clearAllMocks,
  fn,
  importFresh,
  mockModule,
} from '#/test/helpers/mock.js';
import { insertCustomer, insertOrder } from '#/test/helpers/rows.js';

const jobState = {
  /** @type {Record<string, { add: ReturnType<typeof fn>, process: Function }>} */
  jobs: {},
  resolveAuthEmailLocale: fn(),
  sendPasswordResetEmail: fn(),
  sendVerificationEmail: fn(),
};

await mockModule('#/utils/logger.server.js', {
  default: {
    info: fn(),
    warn: fn(),
    error: fn(),
    debug: fn(),
    child: fn(() => ({ info: fn(), error: fn() })),
  },
});

await mockModule('#/libs/config/index.js', {
  default: { baseUrl: 'http://localhost:3000' },
});

await mockModule('#/core/events/index.server.js', {
  on: fn(),
});

await mockModule('#/libs/queue.server.js', {
  default: { id: 'queue' },
  defineQueueJob: fn((name, options) => {
    const add = fn();
    jobState.jobs[name] = { add, process: options.process };
    return { add };
  }),
  createThrottledJob: (fn) => fn,
});

await mockModule('#/emails/locale.server.js', {
  resolveAuthEmailLocale: jobState.resolveAuthEmailLocale,
});

await mockModule('#/emails/index.server.jsx', {
  sendPasswordResetEmail: jobState.sendPasswordResetEmail,
  sendStaffInviteEmail: fn(),
  sendTwoFactorOtpEmail: fn(),
  sendVerificationEmail: jobState.sendVerificationEmail,
  sendOrderConfirmationEmail: fn(),
  sendOrderShippedEmail: fn(),
  sendOrderDeliveredEmail: fn(),
  sendOrderRefundedEmail: fn(),
  sendReturnReceivedEmail: fn(),
  sendCustomerWelcomeEmail: fn(),
  sendAbandonedCartEmail: fn(),
});

describe('auth email queue locale preference', () => {
  beforeEach(() => {
    clearAllMocks();
    jobState.jobs = {};
    jobState.resolveAuthEmailLocale.mockResolvedValue('de');
    jobState.sendPasswordResetEmail.mockResolvedValue(undefined);
    jobState.sendVerificationEmail.mockResolvedValue(undefined);
  });

  it('queues password reset with preferCustomerLocale on the payload', async () => {
    const { queuePasswordResetEmail } = await importFresh(
      '#/emails/job.server.js'
    );

    queuePasswordResetEmail('a@b.com', 'Ada', 'https://example.com/reset', {
      preferCustomerLocale: true,
    });
    queuePasswordResetEmail(
      'admin@b.com',
      'Admin',
      'https://example.com/reset',
      {
        preferCustomerLocale: false,
      }
    );

    expect(jobState.jobs.password_reset_email.add).toHaveBeenNthCalledWith(1, {
      email: 'a@b.com',
      name: 'Ada',
      url: 'https://example.com/reset',
      preferCustomerLocale: true,
    });
    expect(jobState.jobs.password_reset_email.add).toHaveBeenNthCalledWith(2, {
      email: 'admin@b.com',
      name: 'Admin',
      url: 'https://example.com/reset',
      preferCustomerLocale: false,
    });
  });

  it('defaults preferCustomerLocale to false on queue helpers', async () => {
    const { queuePasswordResetEmail, queueVerifyEmail } = await importFresh(
      '#/emails/job.server.js'
    );

    queuePasswordResetEmail('a@b.com', 'Ada', 'https://example.com/reset');
    queueVerifyEmail('a@b.com', 'Ada', 'https://example.com/verify');

    expectCalledWith(
      jobState.jobs.password_reset_email.add,
      match.objectContaining({ preferCustomerLocale: false })
    );
    expectCalledWith(
      jobState.jobs.verify_email.add,
      match.objectContaining({ preferCustomerLocale: false })
    );
  });

  it('password_reset processor uses settings-only when preferCustomerLocale is false', async () => {
    await importFresh('#/emails/job.server.js');

    await jobState.jobs.password_reset_email.process({
      email: 'admin@example.com',
      name: 'Admin',
      url: 'https://example.com/reset',
      preferCustomerLocale: false,
    });

    expect(jobState.resolveAuthEmailLocale).toHaveBeenCalledWith({
      email: 'admin@example.com',
      preferCustomerLocale: false,
    });
    expect(jobState.sendPasswordResetEmail).toHaveBeenCalledWith({
      email: 'admin@example.com',
      name: 'Admin',
      resetUrl: 'https://example.com/reset',
      locale: 'de',
    });
  });

  it('verify_email processor prefers customer locale when payload flag is true', async () => {
    await importFresh('#/emails/job.server.js');

    await jobState.jobs.verify_email.process({
      email: 'cust@example.com',
      name: 'Cust',
      url: 'https://example.com/verify',
      preferCustomerLocale: true,
    });

    expect(jobState.resolveAuthEmailLocale).toHaveBeenCalledWith({
      email: 'cust@example.com',
      preferCustomerLocale: true,
    });
  });
});

describe('order lifecycle emails', () => {
  beforeEach(async () => {
    await resetDatabase();
    clearAllMocks();
    jobState.jobs = {};
  });

  it('queues the shipped email in the customer locale', async () => {
    const { on } = await import('#/core/events/index.server.js');
    await importFresh('#/emails/job.server.js');
    const handler = on.mock.calls.find(
      (call) => call.arguments[0] === 'shipment.shipped'
    ).arguments[1];
    const customer = await insertCustomer({ preferredLocale: 'de' });
    const order = await insertOrder({
      orderNumber: 'ORD-9',
      email: 'buyer@example.com',
      customerId: customer.id,
    });

    await handler({ orderId: order.id, carrier: 'UPS' });
    await handler({ orderId: 'missing' });

    const queued = Object.values(jobState.jobs).flatMap((job) =>
      job.add.mock.calls.map((call) => call.arguments[0])
    );
    expect(queued).toHaveLength(1);
    expect(queued[0]).toMatchObject({
      email: 'buyer@example.com',
      locale: 'de',
      orderNumber: 'ORD-9',
      orderUrl: `http://localhost:3000/account/orders/${order.id}`,
      carrier: 'UPS',
    });
  });
});
