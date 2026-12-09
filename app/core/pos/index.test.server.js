// app/core/pos/index.test.server.js

import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { PosOrder, PosSession, User } from '#/libs/db/schema/index.server.js';

import { db, resetDatabase } from '#/test/helpers/db.js';
import { clearAllMocks, fn, mockModule } from '#/test/helpers/mock.js';
import { insertLocation, insertRow } from '#/test/helpers/rows.js';

await mockModule('#/utils/logger.server.js', {
  default: { info: fn(), error: fn() },
});

await mockModule('#/core/inventory/index.server.js', {
  listLocations: fn(),
});

const { listLocations } = await import('#/core/inventory/index.server.js');
const {
  buildSessionWhere,
  closePosSession,
  createPosDraftOrder,
  getPosSession,
  listPosSessions,
  openPosSession,
  parseCloseSessionInput,
  parseCreateDraftOrderFromForm,
  parseCreateDraftOrderInput,
  parseOpenSessionInput,
  parseSessionListParams,
  serializePosOrder,
  serializeSession,
} = await import('#/core/pos/index.server.js');

/** @type {{ id: string }} */
let staff;

beforeEach(async () => {
  await resetDatabase();
  clearAllMocks();
  staff = await insertRow(User, {
    email: 'alex@example.com',
    name: 'Alex',
  });
});

describe('parseSessionListParams', () => {
  it('parses pagination and filters', () => {
    const params = parseSessionListParams(
      new URLSearchParams('page=2&limit=10&staffId=staff-1&status=open')
    );
    expect(params).toEqual({
      page: 2,
      limit: 10,
      staffId: 'staff-1',
      status: 'open',
    });
  });

  it('rejects invalid session status', () => {
    expect(() =>
      parseSessionListParams(new URLSearchParams('status=invalid'))
    ).toThrow('Invalid POS session status filter.');
  });
});

describe('buildSessionWhere', () => {
  it('builds filters for staff, location, and status', () => {
    expect(
      buildSessionWhere({
        staffId: 'staff-1',
        locationId: 'loc-1',
        status: 'open',
      })
    ).toEqual({
      staffId: 'staff-1',
      locationId: 'loc-1',
      status: 'open',
    });
  });
});

describe('parseOpenSessionInput', () => {
  it('requires staffId', () => {
    expect(() => parseOpenSessionInput({})).toThrow('staffId is required.');
  });

  it('normalizes optional locationId', () => {
    expect(
      parseOpenSessionInput({ staffId: 'staff-1', locationId: 'loc-1' })
    ).toEqual({
      staffId: 'staff-1',
      locationId: 'loc-1',
    });
  });
});

describe('parseCreateDraftOrderInput', () => {
  it('accepts sessionId alias and normalizes currency', () => {
    expect(
      parseCreateDraftOrderInput({
        sessionId: 'sess-1',
        totalCents: 1500,
        currency: 'eur',
      })
    ).toEqual({
      posSessionId: 'sess-1',
      totalCents: 1500,
      currency: 'EUR',
    });
  });

  it('rejects negative totals', () => {
    expect(() =>
      parseCreateDraftOrderInput({ sessionId: 'sess-1', totalCents: -1 })
    ).toThrow('totalCents must be a non-negative integer.');
  });
});

describe('parseCreateDraftOrderFromForm', () => {
  it('parses form fields', () => {
    const formData = new FormData();
    formData.set('sessionId', 'sess-1');
    formData.set('totalCents', '2500');
    formData.set('currency', 'usd');

    expect(parseCreateDraftOrderFromForm(formData)).toEqual({
      posSessionId: 'sess-1',
      totalCents: 2500,
      currency: 'USD',
    });
  });
});

describe('serializeSession', () => {
  it('includes order count and nested orders', () => {
    const serialized = serializeSession({
      id: 'sess-1',
      staffId: 'staff-1',
      locationId: null,
      status: 'open',
      openedAt: new Date('2026-01-01'),
      closedAt: null,
      createdAt: new Date('2026-01-01'),
      updatedAt: new Date('2026-01-01'),
      location: null,
      staff: { id: 'staff-1', name: 'Alex', email: 'alex@example.com' },
      orders: [
        {
          id: 'order-1',
          posSessionId: 'sess-1',
          orderId: null,
          status: 'draft',
          totalCents: 0,
          currency: 'USD',
          createdAt: new Date('2026-01-01'),
          updatedAt: new Date('2026-01-01'),
        },
      ],
    });

    expect(serialized.orderCount).toBe(1);
    expect(serialized.orders).toHaveLength(1);
    expect(serialized.orders[0].status).toBe('draft');
  });
});

describe('POS sessions', () => {
  it('opens a session with its location and staff', async () => {
    const location = await insertLocation({ name: 'Storefront' });

    const session = await openPosSession({
      staffId: staff.id,
      locationId: location.id,
    });

    expect(session).toMatchObject({
      staffId: staff.id,
      status: 'open',
      location: { id: location.id, name: 'Storefront' },
    });
    expect(session.staff).toMatchObject({ name: 'Alex' });
  });

  it('rejects duplicate open sessions and unknown locations', async () => {
    await openPosSession({ staffId: staff.id });

    await expect(openPosSession({ staffId: staff.id })).rejects.toMatchObject({
      code: 'SESSION_ALREADY_OPEN',
    });
    await expect(
      openPosSession({ staffId: staff.id, locationId: 'missing' })
    ).rejects.toMatchObject({ code: 'LOCATION_NOT_FOUND' });
    expect(await db.$count(PosSession)).toBe(1);
  });

  it('lists sessions, newest first, with filters', async () => {
    const closed = await insertRow(PosSession, {
      staffId: staff.id,
      status: 'closed',
      openedAt: new Date('2026-01-01'),
    });
    const open = await insertRow(PosSession, {
      staffId: staff.id,
      openedAt: new Date('2026-01-02'),
    });

    const all = await listPosSessions({ page: 1, limit: 20 });
    const closedOnly = await listPosSessions({ status: 'closed' });

    expect(all.sessions.map((session) => session.id)).toEqual([
      open.id,
      closed.id,
    ]);
    expect(all.total).toBe(2);
    expect(all.totalPages).toBe(1);
    expect(closedOnly.sessions.map((session) => session.id)).toEqual([
      closed.id,
    ]);
  });

  it('getPosSession throws when session is missing', async () => {
    await expect(getPosSession('missing')).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });

  it('closes an open session once', async () => {
    const session = await openPosSession({ staffId: staff.id });

    const closed = await closePosSession(session.id);

    expect(closed.status).toBe('closed');
    expect(closed.closedAt).toBeTruthy();
    await expect(
      closePosSession(parseCloseSessionInput({ sessionId: session.id }))
    ).rejects.toMatchObject({ code: 'SESSION_NOT_OPEN' });
  });
});

describe('createPosDraftOrder', () => {
  it('creates a draft order for an open session', async () => {
    const session = await openPosSession({ staffId: staff.id });

    const order = await createPosDraftOrder({
      sessionId: session.id,
      totalCents: 0,
      currency: 'usd',
    });

    expect(serializePosOrder(order).status).toBe('draft');
    expect(await db.query.posOrder.findMany()).toMatchObject([
      {
        posSessionId: session.id,
        status: 'draft',
        currency: 'USD',
        totalCents: 0,
      },
    ]);
    expect((await getPosSession(session.id)).orders).toHaveLength(1);
  });

  it('refuses closed sessions', async () => {
    const session = await openPosSession({ staffId: staff.id });
    await closePosSession(session.id);

    await expect(
      createPosDraftOrder({ sessionId: session.id, totalCents: 0 })
    ).rejects.toMatchObject({ code: 'SESSION_NOT_OPEN' });
    expect(await db.$count(PosOrder)).toBe(0);
  });
});

describe('loadPosAdminIndexData dependencies', () => {
  it('uses listLocations from inventory core', async () => {
    listLocations.mockResolvedValue([{ id: 'loc-1', name: 'Storefront' }]);

    const { loadPosAdminIndexData } =
      await import('#/core/pos/index.server.js');
    const data = await loadPosAdminIndexData({ staffId: staff.id });

    expect(listLocations).toHaveBeenCalled();
    expect(data.locations).toEqual([{ id: 'loc-1', name: 'Storefront' }]);
    expect(data.openSession).toBeNull();
  });
});
