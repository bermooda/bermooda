// app/core/webhooks/job.test.server.js

import { afterEach, describe, it, mock } from 'node:test';

import { expect } from 'remix/assert';

import { fn, mockModule } from '#/test/helpers/mock.js';

const delivery = {
  attemptDelivery: fn(),
  attemptDueDeliveries: fn(),
  pruneDeliveries: fn(async () => 0),
};
await mockModule('#/core/webhooks/delivery.server.js', delivery);

const { __stopWebhookRetries, startWebhookRetries } =
  await import('#/core/webhooks/job.server.js');

const NODE_ENV = process.env.NODE_ENV;

afterEach(() => {
  __stopWebhookRetries();
  mock.timers.reset();
  process.env.NODE_ENV = NODE_ENV;
});

/** Lets a round's promises settle. */
const settle = () => new Promise((resolve) => setImmediate(resolve));

describe('startWebhookRetries', () => {
  it('looks for due retries at once and every 30 seconds, prunes daily', async () => {
    process.env.NODE_ENV = 'production';
    mock.timers.enable({ apis: ['setInterval'] });

    startWebhookRetries();
    startWebhookRetries();
    await settle();
    expect(delivery.attemptDueDeliveries).toHaveBeenCalledTimes(1);

    mock.timers.tick(30_000);
    await settle();
    expect(delivery.attemptDueDeliveries).toHaveBeenCalledTimes(2);
    expect(delivery.pruneDeliveries).toHaveBeenCalledTimes(1);
  });

  it('skips a round while one runs, and goes on after a failure', async () => {
    process.env.NODE_ENV = 'production';
    mock.timers.enable({ apis: ['setInterval'] });
    let fail = (/** @type {Error} */ _error) => {};
    delivery.attemptDueDeliveries.mockImplementationOnce(
      () => new Promise((_resolve, reject) => (fail = reject))
    );

    startWebhookRetries();
    mock.timers.tick(30_000);
    await settle();
    expect(delivery.attemptDueDeliveries).toHaveBeenCalledTimes(1);

    fail(new Error('database down'));
    await settle();
    mock.timers.tick(30_000);
    await settle();
    expect(delivery.attemptDueDeliveries).toHaveBeenCalledTimes(2);
  });
});
