// app/core/marketing/index.test.server.js

import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { clearAllMocks, fn, mockModule } from '#/test/helpers/mock.js';

await mockModule('#/libs/prisma.server.js', {
  default: {
    customerGroupMember: { findUnique: fn() },
    order: { findMany: fn() },
    customer: { findMany: fn() },
    marketingSegment: {
      findMany: fn(),
      findUnique: fn(),
      create: fn(),
      update: fn(),
      delete: fn(),
      count: fn(),
    },
    marketingCampaign: {
      findMany: fn(),
      findUnique: fn(),
      create: fn(),
      update: fn(),
      count: fn(),
    },
    campaignDelivery: { findUnique: fn(), upsert: fn() },
    abandonedCartSequence: {
      findMany: fn(),
      findUnique: fn(),
      create: fn(),
      update: fn(),
      count: fn(),
      createMany: fn(),
    },
    abandonedCartSend: { findUnique: fn(), create: fn() },
    cart: { findMany: fn() },
  },
});

await mockModule('#/emails/index.server.jsx', {
  sendCampaignEmail: fn(),
});

await mockModule('#/emails/job.server.js', {
  queueAbandonedCart: fn(),
});

const { default: prisma } = await import('#/libs/prisma.server.js');
const {
  createSegment,
  customerMatchesSegment,
  getSegment,
  parseCreateCampaignInput,
  parseCreateAbandonedCartSequenceInput,
  parseCreateSegmentInput,
  parseSegmentRules,
  parseSegmentRulesFromForm,
  parseSegmentRulesInput,
  parseUpdateAbandonedCartSequenceInput,
} = await import('#/core/marketing/index.server.js');

beforeEach(() => {
  clearAllMocks();
});

describe('marketing parsers', () => {
  it('parseSegmentRules returns empty object for invalid JSON', () => {
    expect(parseSegmentRules('not-json')).toEqual({});
  });

  it('parseSegmentRulesInput normalizes numeric rules', () => {
    expect(
      parseSegmentRulesInput({
        minOrders: '3',
        minSpentCents: '10000',
        customerGroupId: ' g1 ',
      })
    ).toEqual({
      minOrders: 3,
      minSpentCents: 10000,
      customerGroupId: 'g1',
    });
  });

  it('parseSegmentRulesFromForm reads form fields', () => {
    const formData = new FormData();
    formData.set('minOrders', '2');
    formData.set('minSpentCents', '5000');
    formData.set('customerGroupId', 'group-1');

    expect(parseSegmentRulesFromForm(formData)).toEqual({
      minOrders: 2,
      minSpentCents: 5000,
      customerGroupId: 'group-1',
    });
  });

  it('parseCreateSegmentInput requires a name', () => {
    expect(() => parseCreateSegmentInput({})).toThrow(/name is required/i);
  });

  it('parseCreateCampaignInput requires all fields', () => {
    expect(() =>
      parseCreateCampaignInput({ segmentId: 's1', name: 'Sale' })
    ).toThrow(/required/i);
  });

  it('parseCreateAbandonedCartSequenceInput validates delay', () => {
    expect(() =>
      parseCreateAbandonedCartSequenceInput({
        name: 'Reminder',
        subject: 'Come back',
        delayMinutes: 0,
      })
    ).toThrow(/delay/i);
  });

  it('parseUpdateAbandonedCartSequenceInput parses active flag', () => {
    expect(parseUpdateAbandonedCartSequenceInput({ active: 'true' })).toEqual({
      active: true,
    });
  });
});

describe('marketing segment matching', () => {
  it('customerMatchesSegment checks minOrders', async () => {
    prisma.customerGroupMember.findUnique.mockResolvedValue(null);
    prisma.order.findMany.mockResolvedValue([{ totalCents: 100 }]);

    const match = await customerMatchesSegment('c1', { minOrders: 2 });
    expect(match).toBe(false);
  });

  it('customerMatchesSegment passes when rules empty', async () => {
    const match = await customerMatchesSegment('c1', {});
    expect(match).toBe(true);
  });

  it('customerMatchesSegment checks customer group', async () => {
    prisma.customerGroupMember.findUnique.mockResolvedValue(null);
    const match = await customerMatchesSegment('c1', {
      customerGroupId: 'g1',
    });
    expect(match).toBe(false);
    expect(prisma.customerGroupMember.findUnique).toHaveBeenCalled();
  });
});

describe('marketing segment CRUD', () => {
  it('getSegment throws NOT_FOUND when missing', async () => {
    prisma.marketingSegment.findUnique.mockResolvedValue(null);

    await expect(getSegment('missing')).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });

  it('createSegment stores parsed rules JSON', async () => {
    prisma.marketingSegment.create.mockResolvedValue({
      id: 'seg-1',
      name: 'VIP',
      rulesJson: '{"minOrders":2}',
      _count: { campaigns: 0 },
    });

    const segment = await createSegment({
      name: 'VIP',
      rules: { minOrders: 2 },
    });

    expect(prisma.marketingSegment.create).toHaveBeenCalledWith({
      data: {
        name: 'VIP',
        rulesJson: '{"minOrders":2}',
      },
      include: { _count: { select: { campaigns: true } } },
    });
    expect(segment.rules).toEqual({ minOrders: 2 });
  });
});
