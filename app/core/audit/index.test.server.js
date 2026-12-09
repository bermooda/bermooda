// app/core/audit/index.test.server.js

import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { AuditLog } from '#/libs/db/schema/index.server.js';

import { db, resetDatabase } from '#/test/helpers/db.js';
import { fn, mockModule } from '#/test/helpers/mock.js';
import { insertRow } from '#/test/helpers/rows.js';

await mockModule('#/utils/logger.server.js', {
  default: { info: fn(), error: fn() },
});

const {
  buildAuditLogWhere,
  entityIdFromPayload,
  entityTypeFromEvent,
  getAuditLog,
  listAuditLogs,
  parseAuditListParams,
  recordAdminAudit,
  recordAuditLog,
  registerAuditSubscribers,
  resolveAuditEntity,
} = await import('#/core/audit/index.server.js');

/** @param {Partial<typeof AuditLog.$inferInsert>} [overrides] */
function insertAuditEntry(overrides = {}) {
  return insertRow(AuditLog, {
    actorType: 'admin',
    actorId: 'user-1',
    actorEmail: 'admin@test.com',
    action: 'customer.updated',
    entityType: 'customer',
    entityId: 'cust-1',
    diffJson: null,
    metadataJson: null,
    createdAt: new Date('2026-01-01'),
    ...overrides,
  });
}

async function entries() {
  return db.query.auditLog.findMany();
}

function createEventBus() {
  const handlers = new Map();
  const on = fn((event, handler) => {
    if (!handlers.has(event)) handlers.set(event, []);
    handlers.get(event).push(handler);
  });
  return { on, handlers };
}

describe('audit', () => {
  beforeEach(resetDatabase);

  it('parseAuditListParams normalizes pagination and filters', () => {
    const params = new URLSearchParams(
      'page=2&limit=200&action=order.created&entityType=order&actorId=u1'
    );
    expect(parseAuditListParams(params)).toEqual({
      page: 2,
      limit: 100,
      action: 'order.created',
      entityType: 'order',
      actorId: 'u1',
    });
  });

  it('buildAuditLogWhere omits empty filters', () => {
    expect(buildAuditLogWhere({ action: 'order.created' })).toEqual({
      action: 'order.created',
    });
    expect(buildAuditLogWhere()).toEqual({});
  });

  it('resolveAuditEntity maps domain events to entity fields', () => {
    expect(resolveAuditEntity('product.deleted', { productId: 'p1' })).toEqual({
      entityType: 'product',
      entityId: 'p1',
    });
    expect(entityTypeFromEvent('payment.refunded')).toBe('refund');
    expect(entityIdFromPayload('payment.refunded', { refundId: 'r1' })).toBe(
      'r1'
    );
  });

  it('recordAuditLog persists an entry', async () => {
    const result = await recordAuditLog({
      actorType: 'admin',
      actorId: 'user-1',
      actorEmail: 'admin@test.com',
      action: 'customer.updated',
      entityType: 'customer',
      entityId: 'cust-1',
      diff: { name: 'Jane' },
    });

    expect(result.diff).toEqual({ name: 'Jane' });
    expect(await entries()).toMatchObject([
      {
        id: result.id,
        action: 'customer.updated',
        diffJson: '{"name":"Jane"}',
        metadataJson: null,
      },
    ]);
  });

  it('recordAdminAudit uses admin actor type', async () => {
    await recordAdminAudit({
      user: { id: 'u1', email: 'a@b.com' },
      action: 'order.cancelled',
      entityType: 'order',
      entityId: 'o1',
    });

    expect(await entries()).toMatchObject([
      { actorType: 'admin', actorId: 'u1', actorEmail: 'a@b.com' },
    ]);
  });

  it('getAuditLog returns a serialized entry', async () => {
    const entry = await insertAuditEntry({ metadataJson: '{"orderId":"o1"}' });

    const result = await getAuditLog(entry.id);

    expect(result.id).toBe(entry.id);
    expect(result.metadata).toEqual({ orderId: 'o1' });
  });

  it('getAuditLog throws NOT_FOUND when missing', async () => {
    await expect(getAuditLog('missing')).rejects.toMatchObject({
      code: 'NOT_FOUND',
      status: 404,
    });
  });

  it('listAuditLogs filters and paginates, newest first', async () => {
    await insertAuditEntry({ action: 'customer.updated' });
    for (let day = 2; day <= 4; day += 1) {
      await insertAuditEntry({
        actorType: 'system',
        actorId: null,
        actorEmail: null,
        action: 'order.created',
        entityType: 'order',
        entityId: `o${day}`,
        metadataJson: `{"orderId":"o${day}"}`,
        createdAt: new Date(`2026-01-0${day}`),
      });
    }

    const result = await listAuditLogs({
      page: 2,
      limit: 2,
      action: 'order.created',
    });

    expect(result.total).toBe(3);
    expect(result.auditLogs).toHaveLength(1);
    expect(result.auditLogs[0].metadata).toEqual({ orderId: 'o2' });
  });

  it('registerAuditSubscribers writes system entries on events', async () => {
    const { on, handlers } = createEventBus();

    registerAuditSubscribers({ on });

    expect(on).toHaveBeenCalled();
    await handlers.get('order.created')[0]({ orderId: 'o99' });

    expect(await entries()).toMatchObject([
      {
        actorType: 'system',
        action: 'order.created',
        entityType: 'order',
        entityId: 'o99',
        metadataJson: '{"orderId":"o99"}',
      },
    ]);
  });

  it('maps product and customer events to their entities', async () => {
    const { on, handlers } = createEventBus();

    registerAuditSubscribers({ on });
    await handlers.get('product.deleted')[0]({ productId: 'prod_99' });
    await handlers.get('customer.registered')[0]({ customerId: 'cust_99' });

    const rows = await entries();
    expect(
      rows
        .map(({ action, entityType, entityId }) => ({
          action,
          entityType,
          entityId,
        }))
        .sort((a, b) => a.action.localeCompare(b.action))
    ).toEqual([
      {
        action: 'customer.registered',
        entityType: 'customer',
        entityId: 'cust_99',
      },
      {
        action: 'product.deleted',
        entityType: 'product',
        entityId: 'prod_99',
      },
    ]);
  });
});
