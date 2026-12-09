// app/core/marketing/index.test.server.js

import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import {
  AbandonedCartSend,
  Cart,
  CartLine,
  CheckoutSession,
  CustomerGroup,
  CustomerGroupMember,
} from '#/libs/db/schema/index.server.js';

import { db, resetDatabase } from '#/test/helpers/db.js';
import { clearAllMocks, fn, mockModule } from '#/test/helpers/mock.js';
import { insertCustomer, insertOrder, insertRow } from '#/test/helpers/rows.js';

await mockModule('#/emails/index.server.jsx', {
  sendCampaignEmail: fn(),
});

await mockModule('#/emails/job.server.js', {
  queueAbandonedCart: fn(),
});

const { sendCampaignEmail } = await import('#/emails/index.server.jsx');
const { queueAbandonedCart } = await import('#/emails/job.server.js');
const {
  createAbandonedCartSequence,
  createCampaign,
  createSegment,
  customerMatchesSegment,
  deleteSegment,
  getCampaign,
  getSegment,
  listAbandonedCartSequences,
  listCampaigns,
  listSegments,
  processAbandonedCarts,
  resolveSegmentCustomers,
  seedDefaultAbandonedCartSequences,
  sendCampaign,
  updateAbandonedCartSequence,
  updateSegment,
  parseCreateCampaignInput,
  parseCreateAbandonedCartSequenceInput,
  parseCreateSegmentInput,
  parseSegmentRules,
  parseSegmentRulesFromForm,
  parseSegmentRulesInput,
  parseUpdateAbandonedCartSequenceInput,
} = await import('#/core/marketing/index.server.js');

beforeEach(async () => {
  await resetDatabase();
  clearAllMocks();
});

const CONSENTED = JSON.stringify({ marketing: true });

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
  it('customerMatchesSegment checks minOrders and minSpentCents, ignoring cancelled orders', async () => {
    const customer = await insertCustomer();
    await insertOrder({ customerId: customer.id, totalCents: 3000 });
    await insertOrder({
      customerId: customer.id,
      totalCents: 9000,
      status: 'cancelled',
    });

    expect(await customerMatchesSegment(customer.id, { minOrders: 2 })).toBe(
      false
    );
    expect(await customerMatchesSegment(customer.id, { minOrders: 1 })).toBe(
      true
    );
    expect(
      await customerMatchesSegment(customer.id, { minSpentCents: 5000 })
    ).toBe(false);
  });

  it('customerMatchesSegment passes when rules empty', async () => {
    expect(await customerMatchesSegment('c1', {})).toBe(true);
  });

  it('customerMatchesSegment checks customer group', async () => {
    const customer = await insertCustomer();
    const group = await insertRow(CustomerGroup, {
      name: 'VIP',
      handle: 'vip',
    });

    expect(
      await customerMatchesSegment(customer.id, { customerGroupId: group.id })
    ).toBe(false);

    await insertRow(CustomerGroupMember, {
      customerGroupId: group.id,
      customerId: customer.id,
    });
    expect(
      await customerMatchesSegment(customer.id, { customerGroupId: group.id })
    ).toBe(true);
  });

  it('resolveSegmentCustomers keeps matching, consenting, not erased customers', async () => {
    const yes = await insertCustomer({ consentJson: CONSENTED });
    await insertCustomer({ consentJson: null });
    await insertCustomer({ consentJson: CONSENTED, erasedAt: new Date() });
    const noOrders = await insertCustomer({ consentJson: CONSENTED });
    await insertOrder({ customerId: yes.id });

    const all = await resolveSegmentCustomers(
      (await createSegment({ name: 'All', rules: {} })).id
    );
    const buyers = await resolveSegmentCustomers(
      (await createSegment({ name: 'Buyers', rules: { minOrders: 1 } })).id
    );

    expect(all.map((c) => c.id).sort()).toEqual([yes.id, noOrders.id].sort());
    expect(buyers.map((c) => c.id)).toEqual([yes.id]);
  });
});

describe('marketing segment CRUD', () => {
  it('getSegment throws NOT_FOUND when missing', async () => {
    await expect(getSegment('missing')).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });

  it('creates, lists, updates and deletes segments with campaign counts', async () => {
    const segment = await createSegment({
      name: 'VIP',
      rules: { minOrders: 2 },
    });
    expect(segment).toMatchObject({
      name: 'VIP',
      rulesJson: '{"minOrders":2}',
      rules: { minOrders: 2 },
      _count: { campaigns: 0 },
    });

    await createCampaign({
      segmentId: segment.id,
      name: 'Sale',
      subject: 'Sale!',
      bodyHtml: '<p>Hi</p>',
    });
    await createSegment({ name: 'Alpha', rules: {} });

    const list = await listSegments({ page: 1, limit: 10 });
    expect(list.total).toBe(2);
    expect(list.segments.map((s) => s.name)).toEqual(['Alpha', 'VIP']);
    expect(list.segments[1]._count).toEqual({ campaigns: 1 });

    const updated = await updateSegment(segment.id, {
      rules: { minSpentCents: 100 },
    });
    expect(updated.rules).toEqual({ minSpentCents: 100 });

    const alpha = list.segments[0];
    await deleteSegment(alpha.id);
    await expect(getSegment(alpha.id)).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });
});

describe('marketing campaigns', () => {
  it('creates a draft or scheduled campaign with its segment', async () => {
    const segment = await createSegment({ name: 'All', rules: {} });

    const draft = await createCampaign({
      segmentId: segment.id,
      name: 'Sale',
      subject: 'Sale!',
      bodyHtml: '<p>Hi</p>',
    });
    const scheduled = await createCampaign({
      segmentId: segment.id,
      name: 'Later',
      subject: 'Soon',
      bodyHtml: '<p>Soon</p>',
      scheduledAt: '2027-01-01T00:00:00.000Z',
    });

    expect(draft).toMatchObject({
      status: 'draft',
      segment: { id: segment.id, rules: {} },
      _count: { deliveries: 0 },
    });
    expect(scheduled.status).toBe('scheduled');
    expect((await listCampaigns()).total).toBe(2);
    await expect(getCampaign('missing')).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });

  it('sends to each matching customer once and records failures', async () => {
    const segment = await createSegment({ name: 'All', rules: {} });
    const campaign = await createCampaign({
      segmentId: segment.id,
      name: 'Sale',
      subject: 'Sale!',
      bodyHtml: '<p>Hi</p>',
    });
    const ok = await insertCustomer({
      email: 'ok@example.com',
      consentJson: CONSENTED,
    });
    await insertCustomer({ email: 'fail@example.com', consentJson: CONSENTED });
    sendCampaignEmail.mockImplementation(async ({ to }) => {
      if (to === 'fail@example.com') throw new Error('bounced');
    });

    const result = await sendCampaign(campaign.id);

    expect(result).toEqual({ sent: 1, total: 2 });
    const deliveries = await db.query.campaignDelivery.findMany({
      orderBy: { email: 'asc' },
    });
    expect(deliveries.map(({ email, status }) => ({ email, status }))).toEqual([
      { email: 'fail@example.com', status: 'failed' },
      { email: 'ok@example.com', status: 'sent' },
    ]);
    expect(deliveries[1].customerId).toBe(ok.id);
    expect((await getCampaign(campaign.id)).status).toBe('sent');
    expect((await getCampaign(campaign.id))._count).toEqual({ deliveries: 2 });
    await expect(sendCampaign(campaign.id)).rejects.toMatchObject({
      code: 'CAMPAIGN_ALREADY_SENT',
    });
  });
});

describe('abandoned cart sequences', () => {
  it('seeds the defaults once, then lists and updates them', async () => {
    await seedDefaultAbandonedCartSequences();
    await seedDefaultAbandonedCartSequences();

    const { sequences, total } = await listAbandonedCartSequences();
    expect(total).toBeGreaterThan(0);
    expect(sequences.map((s) => s.stepNumber)).toEqual(
      [...sequences.map((s) => s.stepNumber)].sort((a, b) => a - b)
    );

    const updated = await updateAbandonedCartSequence(sequences[0].id, {
      active: 'false',
    });
    expect(updated.active).toBe(false);
  });

  it('emails stale carts with lines once per step, skipping completed checkouts', async () => {
    const sequence = await createAbandonedCartSequence({
      name: 'Reminder',
      subject: 'Come back',
      stepNumber: 1,
      delayMinutes: 60,
    });
    const stale = new Date(Date.now() - 2 * 60 * 60 * 1000);
    /** @param {object} values @param {boolean} [withLine] */
    async function cart(values, withLine = true) {
      const row = await insertRow(Cart, {
        token: crypto.randomUUID(),
        updatedAt: stale,
        ...values,
      });
      if (withLine) {
        await insertRow(CartLine, {
          cartId: row.id,
          quantity: 1,
          priceCentsSnapshot: 100,
          titleSnapshot: 'Hat',
        });
      }
      return row;
    }
    const buyer = await insertCustomer({
      email: 'buyer@example.com',
      consentJson: CONSENTED,
    });
    const target = await cart({ customerId: buyer.id });
    await cart({ customerId: buyer.id }, false);
    await cart({ customerId: buyer.id, updatedAt: new Date() });
    const completed = await cart({ customerId: buyer.id });
    await insertRow(CheckoutSession, {
      cartId: completed.id,
      step: 'completed',
    });
    const noConsent = await insertCustomer({ consentJson: null });
    await cart({ customerId: noConsent.id });

    const first = await processAbandonedCarts();
    const again = await processAbandonedCarts();

    expect(first).toEqual({ processed: 1 });
    expect(again).toEqual({ processed: 0 });
    expect(await db.query.abandonedCartSend.findMany()).toMatchObject([
      {
        cartId: target.id,
        sequenceId: sequence.id,
        email: 'buyer@example.com',
      },
    ]);
    expect(queueAbandonedCart).toHaveBeenCalledTimes(1);
    expect(await db.$count(AbandonedCartSend)).toBe(1);
  });
});
