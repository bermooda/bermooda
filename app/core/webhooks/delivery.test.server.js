// app/core/webhooks/delivery.test.server.js
// Deliveries against a real HTTP endpoint and database.

import { createHmac } from 'node:crypto';
import { createServer } from 'node:http';
import { after, before, beforeEach, describe, it } from 'node:test';

import { eq } from 'drizzle-orm';
import { expect } from 'remix/assert';

import {
  WebhookDelivery,
  WebhookSubscription,
} from '#/libs/db/schema/index.server.js';

import { db, resetDatabase } from '#/test/helpers/db.js';
import { fn, mockModule } from '#/test/helpers/mock.js';
import { insertRow } from '#/test/helpers/rows.js';

await mockModule('#/utils/logger.server.js', {
  default: { info: fn(), warn: fn(), error: fn() },
});

const {
  attemptDelivery,
  attemptDueDeliveries,
  DELIVERY_RETENTION_MS,
  MAX_ATTEMPTS,
  pruneDeliveries,
  RETRY_DELAYS_MS,
} = await import('#/core/webhooks/delivery.server.js');

const PAYLOAD = '{"event":"order.created","data":{}}';
const SECRET = 'whsec_test';

let status = 200;
/** @type {Array<{ headers: Record<string, any>, body: string }>} */
let received = [];
const server = createServer(async (request, response) => {
  let body = '';
  for await (const chunk of request) body += chunk;
  received.push({ headers: request.headers, body });
  response.writeHead(status).end('answer');
});
let url = '';

before(async () => {
  process.env.WEBHOOK_ALLOWED_PRIVATE_HOSTS = '127.0.0.1';
  await new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve(undefined));
  });
  const { port } = /** @type {import('node:net').AddressInfo} */ (
    server.address()
  );
  url = `http://127.0.0.1:${port}/hook`;
});

after(() => {
  delete process.env.WEBHOOK_ALLOWED_PRIVATE_HOSTS;
  server.closeAllConnections();
  server.close();
});

beforeEach(async () => {
  await resetDatabase();
  status = 200;
  received = [];
});

/** @param {Partial<typeof WebhookSubscription.$inferInsert>} [values] */
function insertSubscription(values = {}) {
  return insertRow(WebhookSubscription, {
    url,
    events: '["order.created"]',
    secret: SECRET,
    ...values,
  });
}

/**
 * A pending delivery that is due.
 *
 * @param {string} subscriptionId
 * @param {Partial<typeof WebhookDelivery.$inferInsert>} [values]
 */
function insertDelivery(subscriptionId, values = {}) {
  return insertRow(WebhookDelivery, {
    subscriptionId,
    event: 'order.created',
    payload: PAYLOAD,
    nextRetryAt: new Date(Date.now() - 1000),
    ...values,
  });
}

/** @param {string} id */
function findDelivery(id) {
  return db.query.webhookDelivery.findFirst({ where: { id } });
}

/** @param {string} content */
function hmac(content) {
  return 'sha256=' + createHmac('sha256', SECRET).update(content).digest('hex');
}

describe('attemptDelivery', () => {
  it('posts the signed payload and records the success', async () => {
    const { id } = await insertDelivery((await insertSubscription()).id);

    await attemptDelivery(id);

    expect(received).toHaveLength(1);
    const { headers, body } = received[0];
    const timestamp = headers['x-bermooda-timestamp'];
    expect(body).toBe(PAYLOAD);
    expect(Math.abs(Date.now() / 1000 - Number(timestamp)) < 5).toBe(true);
    expect(headers).toMatchObject({
      'content-type': 'application/json',
      'x-bermooda-signature': hmac(PAYLOAD),
      'x-bermooda-signature-v2': hmac(`${timestamp}.${PAYLOAD}`),
      'x-bermooda-event': 'order.created',
      'x-bermooda-delivery': id,
    });
    expect(await findDelivery(id)).toMatchObject({
      status: 'success',
      attempts: 1,
      responseStatus: 200,
      responseBody: 'answer',
      error: null,
      nextRetryAt: null,
    });
  });

  it('schedules each retry in the database, then gives up', async () => {
    status = 500;
    const { id } = await insertDelivery((await insertSubscription()).id);

    for (const [index, delay] of RETRY_DELAYS_MS.entries()) {
      const startedAt = Date.now();
      await attemptDelivery(id);
      const delivery = await findDelivery(id);
      expect(delivery).toMatchObject({
        status: 'pending',
        attempts: index + 1,
        responseStatus: 500,
      });
      const wait = delivery.nextRetryAt.getTime() - startedAt;
      expect(wait >= delay && wait < delay + 5000).toBe(true);

      // Not due yet.
      await attemptDelivery(id);
      expect(received).toHaveLength(index + 1);

      await db
        .update(WebhookDelivery)
        .set({ nextRetryAt: new Date(Date.now() - 1) })
        .where(eq(WebhookDelivery.id, id));
    }

    await attemptDelivery(id);
    expect(received).toHaveLength(MAX_ATTEMPTS);
    expect(await findDelivery(id)).toMatchObject({
      status: 'failed',
      attempts: MAX_ATTEMPTS,
      nextRetryAt: null,
    });
  });

  it('is sent once when several processes attempt it', async () => {
    const { id } = await insertDelivery((await insertSubscription()).id);

    await Promise.all(Array.from({ length: 5 }, () => attemptDelivery(id)));

    expect(received).toHaveLength(1);
    expect(await findDelivery(id)).toMatchObject({
      status: 'success',
      attempts: 1,
    });
  });

  it('drops deliveries of a paused webhook', async () => {
    const subscription = await insertSubscription({ active: false });
    const { id } = await insertDelivery(subscription.id, { attempts: 2 });

    await attemptDelivery(id);

    expect(received).toHaveLength(0);
    expect(await findDelivery(id)).toMatchObject({
      status: 'failed',
      attempts: 2,
      error: 'The webhook is paused',
      nextRetryAt: null,
    });
  });

  it('does not post to an address saved before the check', async () => {
    const subscription = await insertSubscription({
      url: url.replace('127.0.0.1', 'localhost'),
    });
    const { id } = await insertDelivery(subscription.id);

    await attemptDelivery(id);

    expect(received).toHaveLength(0);
    const delivery = await findDelivery(id);
    expect(delivery).toMatchObject({ status: 'pending', attempts: 1 });
    expect(delivery.error).toContain('not a public address');
  });

  it('treats a redirect as a failure and says why', async () => {
    status = 302;
    const { id } = await insertDelivery((await insertSubscription()).id);

    await attemptDelivery(id);

    const delivery = await findDelivery(id);
    expect(delivery).toMatchObject({ status: 'pending', responseStatus: 302 });
    expect(delivery.error).toContain('redirects are not followed');
  });

  it('still sends a queued delivery from before the column', async () => {
    const { id } = await insertDelivery((await insertSubscription()).id, {
      nextRetryAt: null,
    });
    await attemptDelivery(id);
    expect(received).toHaveLength(1);
  });
});

describe('attemptDueDeliveries', () => {
  it('sends every due delivery and leaves the others', async () => {
    const { id: subscriptionId } = await insertSubscription();
    for (let index = 0; index < 25; index++) {
      await insertDelivery(subscriptionId);
    }
    const later = await insertDelivery(subscriptionId, {
      nextRetryAt: new Date(Date.now() + 60_000),
    });
    const legacy = await insertDelivery(subscriptionId, { nextRetryAt: null });
    const failed = await insertDelivery(subscriptionId, { status: 'failed' });

    await attemptDueDeliveries();

    expect(received).toHaveLength(25);
    const untouched = [later.id, legacy.id, failed.id];
    for (const id of untouched) {
      expect((await findDelivery(id))?.attempts).toBe(0);
    }
  });

  it('gives up on a delivery whose last attempt never finished', async () => {
    const { id } = await insertDelivery((await insertSubscription()).id, {
      attempts: MAX_ATTEMPTS,
    });
    await attemptDueDeliveries();
    expect(received).toHaveLength(0);
    expect((await findDelivery(id))?.status).toBe('failed');
  });
});

describe('pruneDeliveries', () => {
  it('deletes deliveries older than the retention', async () => {
    const { id: subscriptionId } = await insertSubscription();
    await insertDelivery(subscriptionId, {
      status: 'success',
      createdAt: new Date(Date.now() - DELIVERY_RETENTION_MS - 60_000),
    });
    const recent = await insertDelivery(subscriptionId, {
      createdAt: new Date(Date.now() - DELIVERY_RETENTION_MS + 60_000),
    });

    expect(await pruneDeliveries()).toBe(1);
    expect(
      (await db.query.webhookDelivery.findMany()).map(({ id }) => id)
    ).toEqual([recent.id]);
  });
});
