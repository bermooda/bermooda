/**
 * Subscription plans/subscriptions and POS sessions/orders.
 */

import {
  Location,
  Order,
  PosOrder,
  PosSession,
  Subscription,
  SubscriptionPlan,
} from '#/libs/db/schema/index.server.js';

import { listSeedCustomers } from './customers.js';
import { daysAgo } from './helpers.js';
import { VARIANT_IDS } from './ids.js';
import { findOne, upsert } from './rows.js';

/**
 * @param {import('#/libs/db/client.server.js').Database} db
 * @param {string} adminUserId
 */
export async function seedSubscriptionsPos(db, adminUserId) {
  const customers = await listSeedCustomers(db);

  const monthly = await upsert(db, SubscriptionPlan, {
    where: { id: 'seed-plan-tea-monthly' },
    create: {
      id: 'seed-plan-tea-monthly',
      name: 'Herbal tea — monthly',
      variantId: VARIANT_IDS.herbalTea,
      interval: 'month',
      intervalCount: 1,
      active: true,
    },
    update: {
      name: 'Herbal tea — monthly',
      active: true,
      variantId: VARIANT_IDS.herbalTea,
    },
  });

  const annual = await upsert(db, SubscriptionPlan, {
    where: { id: 'seed-plan-speaker-annual' },
    create: {
      id: 'seed-plan-speaker-annual',
      name: 'Speaker care kit — annual',
      variantId: VARIANT_IDS.bambooSpeaker,
      interval: 'year',
      intervalCount: 1,
      active: true,
    },
    update: {
      name: 'Speaker care kit — annual',
      active: true,
    },
  });

  if (customers[0]) {
    await upsert(db, Subscription, {
      where: { id: 'seed-sub-01' },
      create: {
        id: 'seed-sub-01',
        customerId: customers[0].id,
        planId: monthly.id,
        status: 'active',
        currentPeriodEnd: daysAgo(-20),
      },
      update: {
        status: 'active',
        planId: monthly.id,
        currentPeriodEnd: daysAgo(-20),
      },
    });
  }
  if (customers[1]) {
    await upsert(db, Subscription, {
      where: { id: 'seed-sub-02' },
      create: {
        id: 'seed-sub-02',
        customerId: customers[1].id,
        planId: annual.id,
        status: 'paused',
        currentPeriodEnd: daysAgo(-60),
      },
      update: {
        status: 'paused',
        planId: annual.id,
      },
    });
  }
  if (customers[2]) {
    await upsert(db, Subscription, {
      where: { id: 'seed-sub-03' },
      create: {
        id: 'seed-sub-03',
        customerId: customers[2].id,
        planId: monthly.id,
        status: 'cancelled',
        currentPeriodEnd: daysAgo(5),
      },
      update: { status: 'cancelled' },
    });
  }

  // POS
  const location = await findOne(db, Location, {
    where: { code: 'storefront' },
  });

  if (!adminUserId) {
    console.warn('No admin user id; skipping POS seed.');
    console.log('Seeded subscription plans and subscriptions.');
    return;
  }

  const session = await upsert(db, PosSession, {
    where: { id: 'seed-pos-session-01' },
    create: {
      id: 'seed-pos-session-01',
      staffId: adminUserId,
      locationId: location?.id ?? null,
      status: 'open',
      openedAt: daysAgo(0),
    },
    update: {
      status: 'open',
      locationId: location?.id ?? null,
    },
  });

  // Link a completed POS order to an existing demo order when present
  const linkedOrder = await findOne(db, Order, {
    where: { orderNumber: 'DEMO-1013' },
  });

  await upsert(db, PosOrder, {
    where: { id: 'seed-pos-order-01' },
    create: {
      id: 'seed-pos-order-01',
      posSessionId: session.id,
      orderId: linkedOrder?.id ?? null,
      status: linkedOrder ? 'completed' : 'draft',
      totalCents: linkedOrder?.totalCents ?? 0,
      currency: 'USD',
    },
    update: {
      orderId: linkedOrder?.id ?? null,
      status: linkedOrder ? 'completed' : 'draft',
      totalCents: linkedOrder?.totalCents ?? 0,
    },
  });

  await upsert(db, PosOrder, {
    where: { id: 'seed-pos-order-02' },
    create: {
      id: 'seed-pos-order-02',
      posSessionId: session.id,
      status: 'draft',
      totalCents: 4200,
      currency: 'USD',
    },
    update: {
      status: 'draft',
      totalCents: 4200,
    },
  });

  console.log('Seeded subscriptions and POS session/orders.');
}
