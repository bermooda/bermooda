// app/core/retention/index.test.server.js

import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { inBatches } from '#/libs/db/batch/index.server.js';
import {
  CustomerSession,
  CustomerVerification,
  ExportRun,
  Session,
  User,
  Verification,
  WebhookEvent,
} from '#/libs/db/schema/index.server.js';
import {
  clearOldExportFiles,
  clearOldWebhookPayloads,
  deleteExpiredAuthRows,
} from '#/core/retention/index.server.js';

import { db, resetDatabase } from '#/test/helpers/db.js';
import { insertCustomer, insertRow, insertRows } from '#/test/helpers/rows.js';

const daysAgo = (days) => new Date(Date.now() - days * 24 * 60 * 60 * 1000);

beforeEach(resetDatabase);

describe('deleteExpiredAuthRows', () => {
  it('deletes admin and customer rows that expired over a day ago', async () => {
    const user = await insertRow(User, {
      name: 'Ada',
      email: 'ada@example.com',
    });
    const customer = await insertCustomer();
    for (const [token, expiresAt] of [
      ['old', daysAgo(2)],
      ['recent', daysAgo(0.5)],
      ['valid', daysAgo(-1)],
    ]) {
      await insertRow(Session, { token, expiresAt, userId: user.id });
      await insertRow(CustomerSession, {
        token,
        expiresAt,
        customerId: customer.id,
      });
      const code = { identifier: token, value: 'x', expiresAt };
      await insertRow(Verification, code);
      await insertRow(CustomerVerification, code);
    }

    expect(await deleteExpiredAuthRows()).toEqual({ count: 4 });

    const kept = ['recent', 'valid'];
    for (const table of ['session', 'customerSession']) {
      const rows = await db.query[table].findMany();
      expect(rows.map((row) => row.token).sort()).toEqual(kept);
    }
    for (const table of ['verification', 'customerVerification']) {
      const rows = await db.query[table].findMany();
      expect(rows.map((row) => row.identifier).sort()).toEqual(kept);
    }
  });
});

describe('clearOldWebhookPayloads', () => {
  it('empties old processed payloads and keeps every row', async () => {
    const event = (eventId, values) => ({
      provider: 'stripe',
      eventId,
      type: 'payment.succeeded',
      payload: '{"email":"buyer@example.com"}',
      processedAt: daysAgo(91),
      createdAt: daysAgo(91),
      ...values,
    });
    await insertRows(WebhookEvent, [
      event('old'),
      event('recent', { createdAt: daysAgo(89) }),
      event('unprocessed', { processedAt: null }),
    ]);

    expect(await clearOldWebhookPayloads()).toEqual({ count: 1 });
    expect(await clearOldWebhookPayloads()).toEqual({ count: 0 });

    const rows = await db.query.webhookEvent.findMany();
    expect(rows).toHaveLength(3);
    const cleared = rows.filter((row) => row.payload === '');
    expect(cleared.map((row) => row.eventId)).toEqual(['old']);
  });
});

describe('clearOldExportFiles', () => {
  it('drops old files and keeps the runs, in more than one batch', async () => {
    const run = (createdAt) => ({
      exportType: 'orders',
      status: 'completed',
      rowCount: 7,
      fileContent: 'id',
      createdAt,
    });
    await insertRows(
      ExportRun,
      Array.from({ length: 501 }, () => run(daysAgo(91)))
    );
    const recent = await insertRow(ExportRun, run(daysAgo(89)));

    expect(await clearOldExportFiles()).toEqual({ count: 501 });

    const rows = await db.query.exportRun.findMany();
    expect(rows).toHaveLength(502);
    expect(rows.every((row) => row.rowCount === 7)).toBe(true);
    const withFile = rows.filter((row) => row.fileContent);
    expect(withFile.map((row) => row.id)).toEqual([recent.id]);
  });
});

describe('inBatches', () => {
  it('goes on until a batch is not full', async () => {
    const batches = [2, 2, 1];
    const limits = [];
    const total = await inBatches(async (limit) => {
      limits.push(limit);
      return batches.shift() ?? 0;
    }, 2);

    expect(total).toBe(5);
    expect(limits).toEqual([2, 2, 2]);
  });
});
