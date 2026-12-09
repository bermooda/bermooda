// app/core/subscriptions/index.test.server.js

import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { resetDatabase } from '#/test/helpers/db.js';
import { clearAllMocks, fn, mockModule } from '#/test/helpers/mock.js';
import { insertCustomer, insertVariant } from '#/test/helpers/rows.js';

await mockModule('#/utils/logger.server.js', {
  default: { info: fn(), error: fn() },
});

await mockModule('#/core/inventory/index.server.js', {
  listRecentVariantsForInventory: fn(),
});

await mockModule('#/core/catalog/translations.server.js', {
  loadProductTitleMap: fn(),
});

const { loadProductTitleMap } =
  await import('#/core/catalog/translations.server.js');
const { listRecentVariantsForInventory } =
  await import('#/core/inventory/index.server.js');
const {
  buildPlanWhere,
  buildSubscriptionWhere,
  cancelSubscription,
  createSubscription,
  createSubscriptionPlan,
  getSubscription,
  getSubscriptionPlan,
  listSubscriptionPlans,
  listSubscriptions,
  loadSubscriptionPlanAdminData,
  parseCreatePlanFromForm,
  parseCreatePlanInput,
  parseCreateSubscriptionInput,
  parsePlanListParams,
  parseSubscriptionListParams,
  parseUpdatePlanInput,
  serializePlan,
  serializeSubscription,
  SUBSCRIPTION_INTERVALS,
  SUBSCRIPTION_STATUSES,
  updateSubscriptionPlan,
} = await import('#/core/subscriptions/index.server.js');

beforeEach(async () => {
  await resetDatabase();
  clearAllMocks();
  loadProductTitleMap.mockResolvedValue(new Map());
});

/** @param {object} [input] */
function createPlan(input = {}) {
  return createSubscriptionPlan({
    name: 'Monthly',
    interval: 'month',
    intervalCount: 1,
    ...input,
  });
}

/** A customer with an active subscription to a new plan. */
async function insertSubscription() {
  const customer = await insertCustomer({
    email: 'a@example.com',
    name: 'Alex',
  });
  const plan = await createPlan();
  const subscription = await createSubscription({
    customerId: customer.id,
    planId: plan.id,
  });
  return { customer, plan, subscription };
}

describe('parsePlanListParams', () => {
  it('parses pagination and activeOnly filter', () => {
    const params = parsePlanListParams(
      new URLSearchParams('page=2&limit=10&activeOnly=false')
    );
    expect(params).toEqual({
      page: 2,
      limit: 10,
      activeOnly: false,
    });
  });
});

describe('buildPlanWhere', () => {
  it('returns empty where when activeOnly is false', () => {
    expect(buildPlanWhere({ activeOnly: false })).toEqual({});
  });

  it('filters to active plans when activeOnly is true', () => {
    expect(buildPlanWhere({ activeOnly: true })).toEqual({ active: true });
  });
});

describe('parseCreatePlanInput', () => {
  it('validates name and interval', () => {
    expect(() =>
      parseCreatePlanInput({ name: '  ', interval: 'month' })
    ).toThrow('Plan name is required');

    expect(() =>
      parseCreatePlanInput({ name: 'Monthly', interval: 'bogus' })
    ).toThrow('Invalid subscription interval');
  });

  it('normalizes create payload', () => {
    expect(
      parseCreatePlanInput({
        name: ' Monthly ',
        variantId: 'var_1',
        interval: 'month',
        intervalCount: 2,
      })
    ).toEqual({
      name: 'Monthly',
      variantId: 'var_1',
      interval: 'month',
      intervalCount: 2,
    });
  });
});

describe('parseCreatePlanFromForm', () => {
  it('parses admin form fields', () => {
    const formData = new FormData();
    formData.set('name', 'Weekly box');
    formData.set('variantId', 'var_1');
    formData.set('interval', 'week');
    formData.set('intervalCount', '2');

    expect(parseCreatePlanFromForm(formData)).toEqual({
      name: 'Weekly box',
      variantId: 'var_1',
      interval: 'week',
      intervalCount: 2,
    });
  });
});

describe('parseUpdatePlanInput', () => {
  it('accepts active toggle updates', () => {
    expect(parseUpdatePlanInput({ active: false })).toEqual({ active: false });
  });

  it('rejects empty updates', () => {
    expect(() => parseUpdatePlanInput({})).toThrow('No plan fields to update');
  });
});

describe('parseSubscriptionListParams', () => {
  it('parses filters and pagination', () => {
    const params = parseSubscriptionListParams(
      new URLSearchParams('page=1&limit=5&customerId=cust_1&status=active')
    );
    expect(params).toEqual({
      page: 1,
      limit: 5,
      customerId: 'cust_1',
      status: 'active',
    });
  });

  it('rejects invalid status filters', () => {
    expect(() => parseSubscriptionListParams({ status: 'bogus' })).toThrow(
      'Invalid subscription status filter'
    );
  });
});

describe('buildSubscriptionWhere', () => {
  it('builds combined filters', () => {
    expect(
      buildSubscriptionWhere({
        customerId: 'cust_1',
        planId: 'plan_1',
        status: 'active',
      })
    ).toEqual({
      customerId: 'cust_1',
      planId: 'plan_1',
      status: 'active',
    });
  });
});

describe('parseCreateSubscriptionInput', () => {
  it('requires customerId and planId', () => {
    expect(() =>
      parseCreateSubscriptionInput({ customerId: 'cust_1' })
    ).toThrow('planId is required');
  });
});

describe('serializePlan', () => {
  it('serializes plan timestamps and variant', () => {
    const createdAt = new Date('2026-01-01T00:00:00.000Z');
    const serialized = serializePlan({
      id: 'plan_1',
      name: 'Monthly',
      variantId: 'var_1',
      interval: 'month',
      intervalCount: 1,
      active: true,
      createdAt,
      updatedAt: createdAt,
      variant: {
        id: 'var_1',
        sku: 'SKU-1',
        productId: 'prod_1',
        product: { title: 'Coffee' },
      },
    });

    expect(serialized).toMatchObject({
      id: 'plan_1',
      name: 'Monthly',
      variant: {
        sku: 'SKU-1',
        productTitle: 'Coffee',
      },
      createdAt: createdAt.toISOString(),
    });
  });
});

describe('serializeSubscription', () => {
  it('serializes subscription relations', () => {
    const serialized = serializeSubscription({
      id: 'sub_1',
      customerId: 'cust_1',
      planId: 'plan_1',
      status: 'active',
      externalSubscriptionId: 'ext_1',
      currentPeriodEnd: null,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      plan: {
        id: 'plan_1',
        name: 'Monthly',
        interval: 'month',
        intervalCount: 1,
        active: true,
      },
      customer: {
        id: 'cust_1',
        email: 'a@example.com',
        name: 'Alex',
      },
    });

    expect(serialized.plan.name).toBe('Monthly');
    expect(serialized.customer.email).toBe('a@example.com');
  });
});

describe('subscription plans', () => {
  it('lists plans, active only by default', async () => {
    await createPlan({ name: 'Monthly' });
    const old = await createPlan({ name: 'Old' });
    await updateSubscriptionPlan(old.id, { active: false });

    const all = await listSubscriptionPlans({ activeOnly: false });
    const active = await listSubscriptionPlans(
      new URLSearchParams('activeOnly=true')
    );

    expect(all.total).toBe(2);
    expect(all.page).toBe(1);
    expect(active.plans.map((plan) => plan.name)).toEqual(['Monthly']);
  });

  it('getSubscriptionPlan throws NOT_FOUND when plan is missing', async () => {
    await expect(getSubscriptionPlan('missing')).rejects.toMatchObject({
      code: 'NOT_FOUND',
      planId: 'missing',
    });
  });

  it('loads product titles from translations', async () => {
    const variant = await insertVariant({ sku: 'SKU-1' });
    const created = await createPlan({ name: 'Annual', variantId: variant.id });
    loadProductTitleMap.mockResolvedValue(
      new Map([[variant.productId, 'Speaker']])
    );

    const plan = await getSubscriptionPlan(created.id);

    expect(loadProductTitleMap).toHaveBeenCalledWith([variant.productId], 'en');
    expect(plan.variant).toMatchObject({
      id: variant.id,
      sku: 'SKU-1',
      productTitle: 'Speaker',
    });
  });

  it('creates and updates a serialized plan', async () => {
    const plan = await createPlan();
    expect(plan).toMatchObject({ name: 'Monthly', active: true });

    const updated = await updateSubscriptionPlan(plan.id, { active: false });
    expect(updated.active).toBe(false);
  });
});

describe('customer subscriptions', () => {
  it('creates, lists and cancels a subscription', async () => {
    const { customer, subscription } = await insertSubscription();
    expect(subscription).toMatchObject({
      status: 'active',
      customer: { email: 'a@example.com' },
      plan: { name: 'Monthly' },
    });

    const list = await listSubscriptions({ customerId: customer.id });
    expect(list.subscriptions).toHaveLength(1);
    expect(list.total).toBe(1);
    const byStatus = await listSubscriptions(
      new URLSearchParams('status=cancelled')
    );
    expect(byStatus.total).toBe(0);

    const cancelled = await cancelSubscription(subscription.id);
    expect(cancelled.status).toBe('cancelled');
    expect((await getSubscription(subscription.id)).status).toBe('cancelled');
  });

  it('getSubscription throws NOT_FOUND when subscription is missing', async () => {
    await expect(getSubscription('nope')).rejects.toMatchObject({
      code: 'NOT_FOUND',
      subscriptionId: 'nope',
    });
  });
});

describe('constants', () => {
  it('exports interval and status lists', () => {
    expect(SUBSCRIPTION_INTERVALS).toContain('month');
    expect(SUBSCRIPTION_STATUSES).toContain('cancelled');
  });
});

describe('subscriptions edge cases', () => {
  const fails = (call, code) => {
    let error;
    try {
      call();
    } catch (err) {
      error = err;
    }
    expect(error?.code).toBe(code);
  };

  it('reads activeOnly from 1 and anything else as false', () => {
    expect(parsePlanListParams({ activeOnly: '1' }).activeOnly).toBe(true);
    expect(parsePlanListParams({ activeOnly: 'no' }).activeOnly).toBe(false);
    expect('activeOnly' in parsePlanListParams()).toBe(false);
  });

  it('builds an empty plan filter unless activeOnly is true', () => {
    expect(buildPlanWhere({ activeOnly: false })).toEqual({});
    expect(buildPlanWhere()).toEqual({});
  });

  it('defaults a new plan to a monthly interval of 1 and rejects bad input', () => {
    expect(parseCreatePlanInput({ name: ' Box ', intervalCount: 3 })).toEqual({
      name: 'Box',
      variantId: null,
      interval: 'month',
      intervalCount: 3,
    });
    expect(parseCreatePlanInput({ name: 'Box' }).intervalCount).toBe(1);
    fails(() => parseCreatePlanInput(), 'PLAN_NAME_REQUIRED');
    fails(
      () => parseCreatePlanInput({ name: 'Box', interval: 'fortnight' }),
      'INVALID_SUBSCRIPTION_INTERVAL'
    );
    fails(
      () => parseCreatePlanInput({ name: 'Box', intervalCount: 0 }),
      'INVALID_INTERVAL_COUNT'
    );
  });

  it('parses every update field and rejects bad ones', () => {
    expect(
      parseUpdatePlanInput({
        name: ' New ',
        active: 0,
        interval: 'year',
        intervalCount: '2',
      })
    ).toEqual({
      name: 'New',
      active: false,
      interval: 'year',
      intervalCount: 2,
    });
    expect(parseUpdatePlanInput({ intervalCount: 4 })).toEqual({
      intervalCount: 4,
    });
    fails(() => parseUpdatePlanInput({ name: null }), 'PLAN_NAME_REQUIRED');
    fails(
      () => parseUpdatePlanInput({ interval: null }),
      'INVALID_SUBSCRIPTION_INTERVAL'
    );
    fails(
      () => parseUpdatePlanInput({ intervalCount: 'x' }),
      'INVALID_INTERVAL_COUNT'
    );
    fails(() => parseUpdatePlanInput(), 'PLAN_UPDATE_EMPTY');
  });

  it('parses subscription list filters and rejects an unknown status', () => {
    expect(
      parseSubscriptionListParams({
        customerId: ' c1 ',
        planId: 'p1',
        status: 'active',
      })
    ).toMatchObject({ customerId: 'c1', planId: 'p1', status: 'active' });
    expect('status' in parseSubscriptionListParams()).toBe(false);
    fails(
      () => parseSubscriptionListParams({ status: 'paused-ish' }),
      'INVALID_SUBSCRIPTION_STATUS'
    );
    expect(buildSubscriptionWhere()).toEqual({});
  });

  it('keeps a valid period end, drops an invalid one and needs both ids', () => {
    const end = new Date('2027-01-01T00:00:00Z');
    expect(
      parseCreateSubscriptionInput({
        customerId: 'c1',
        planId: 'p1',
        currentPeriodEnd: end,
        externalSubscriptionId: ' ext ',
      })
    ).toEqual({
      customerId: 'c1',
      planId: 'p1',
      externalSubscriptionId: 'ext',
      currentPeriodEnd: end,
    });
    expect(
      parseCreateSubscriptionInput({
        customerId: 'c1',
        planId: 'p1',
        currentPeriodEnd: '2027-02-01',
      }).currentPeriodEnd
    ).toEqual(new Date('2027-02-01'));
    expect(
      parseCreateSubscriptionInput({
        customerId: 'c1',
        planId: 'p1',
        currentPeriodEnd: 'not a date',
      }).currentPeriodEnd
    ).toBe(null);
    fails(() => parseCreateSubscriptionInput(), 'CUSTOMER_ID_REQUIRED');
    fails(
      () => parseCreateSubscriptionInput({ customerId: 'c1' }),
      'PLAN_ID_REQUIRED'
    );
  });

  it('serializes plans and subscriptions with missing optional fields', () => {
    const plan = serializePlan({
      id: 'p1',
      name: 'Box',
      interval: 'month',
      intervalCount: 1,
      active: true,
      createdAt: '2026-01-01',
      updatedAt: '2026-01-02',
      productTitle: 'Stored title',
      variant: { id: 'v1', product: { title: 'Product' } },
    });
    expect(plan.createdAt).toBe('2026-01-01');
    expect(plan.variant).toEqual({
      id: 'v1',
      sku: null,
      productId: null,
      productTitle: 'Stored title',
    });
    expect(
      serializePlan({
        id: 'p1',
        variant: { id: 'v1', product: { title: 'P' } },
      }).variant.productTitle
    ).toBe('P');
    expect(
      serializePlan({ id: 'p1', variant: { id: 'v1' } }).variant.productTitle
    ).toBe(null);

    const sub = serializeSubscription({
      id: 's1',
      customerId: 'c1',
      planId: 'p1',
      status: 'active',
      currentPeriodEnd: '2027-01-01',
      createdAt: '2026-01-01',
      updatedAt: '2026-01-01',
      plan: {
        id: 'p1',
        name: 'Box',
        interval: 'month',
        intervalCount: 1,
        active: true,
      },
      customer: { id: 'c1' },
    });
    expect(sub.currentPeriodEnd).toBe('2027-01-01');
    expect(sub.externalSubscriptionId).toBe(null);
    expect(sub.customer).toEqual({ id: 'c1', email: null, name: null });
    expect(serializeSubscription({ id: 's1' }).currentPeriodEnd).toBe(null);
  });

  it('loads the admin plans page with recent variants', async () => {
    const variant = await insertVariant();
    await createPlan({ name: 'Box', variantId: variant.id });
    const bare = await createPlan({ name: 'Bare' });
    await updateSubscriptionPlan(bare.id, { active: false });
    listRecentVariantsForInventory.mockResolvedValue([{ id: 'v1' }]);

    const data = await loadSubscriptionPlanAdminData();

    expect(data.total).toBe(2);
    expect(data.limit).toBe(100);
    expect(data.variants).toEqual([{ id: 'v1' }]);
    const box = data.plans.find((plan) => plan.name === 'Box');
    expect(box.variant.productTitle).toBe(null);
    expect(listRecentVariantsForInventory).toHaveBeenCalledWith({ take: 50 });
  });

  it('rejects a plan for an unknown variant and a subscription for an unknown customer', async () => {
    await expect(
      createSubscriptionPlan({ name: 'Box', variantId: 'missing' })
    ).rejects.toMatchObject({ code: 'VARIANT_NOT_FOUND', status: 404 });

    const plan = await createPlan();
    await expect(
      createSubscription({ customerId: 'missing', planId: plan.id })
    ).rejects.toMatchObject({ code: 'NOT_FOUND', status: 404 });
    await expect(
      createSubscription({ customerId: 'missing', planId: 'missing' })
    ).rejects.toMatchObject({ code: 'NOT_FOUND', planId: 'missing' });
  });
});
