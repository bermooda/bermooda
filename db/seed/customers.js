/**
 * Demo customers with credential accounts and addresses.
 */

import bcrypt from 'bcryptjs';

import {
  Address,
  Customer,
  CustomerAccount,
} from '#/libs/db/schema/index.server.js';

import { DEMO_ADDRESS, daysAgo } from './helpers.js';
import { customerId } from './ids.js';
import {
  create,
  findMany,
  findOne,
  findOneOrThrow,
  update,
  upsert,
} from './rows.js';

const DEMO_CUSTOMER_PASSWORD =
  process.env.SEED_CUSTOMER_PASSWORD ?? 'changeme123!';

const CUSTOMER_NAMES = [
  ['Alex', 'Rivera'],
  ['Jordan', 'Lee'],
  ['Sam', 'Patel'],
  ['Casey', 'Nguyen'],
  ['Riley', 'Brooks'],
  ['Morgan', 'Chen'],
  ['Taylor', 'Garcia'],
  ['Quinn', 'Murphy'],
  ['Avery', 'Kim'],
  ['Parker', 'Sullivan'],
  ['Reese', 'Torres'],
  ['Blake', 'Anderson'],
  ['Cameron', 'Wright'],
  ['Drew', 'Foster'],
  ['Jamie', 'Hayes'],
];

/**
 * @param {import('#/libs/db/client.server.js').Database} db
 */
export async function seedCustomers(db) {
  const passwordHash = await bcrypt.hash(DEMO_CUSTOMER_PASSWORD, 12);

  for (let i = 0; i < CUSTOMER_NAMES.length; i++) {
    const index = i + 1;
    const id = customerId(index);
    const [firstName, lastName] = CUSTOMER_NAMES[i];
    const email =
      index === 1
        ? 'customer@bermooda.dev'
        : `${firstName.toLowerCase()}.${lastName.toLowerCase()}@example.com`;
    const name = `${firstName} ${lastName}`;

    await upsert(db, Customer, {
      where: { email },
      create: {
        id,
        email,
        name,
        emailVerified: true,
        phone: `+1-415-555-${String(1000 + index).slice(-4)}`,
        preferredLocale: index % 3 === 0 ? 'de' : 'en',
        createdAt: daysAgo(40 - index),
      },
      update: {
        name,
        emailVerified: true,
        phone: `+1-415-555-${String(1000 + index).slice(-4)}`,
      },
    });

    // Resolve actual customer id (email upsert may keep prior id on re-seed)
    const customer = await findOneOrThrow(db, Customer, {
      where: { email },
    });

    const credential = await findOne(db, CustomerAccount, {
      where: {
        customerId: customer.id,
        providerId: 'credential',
      },
    });
    if (credential) {
      // better-auth (>= 1.7) signs in only when accountId is the customer's id.
      await update(db, CustomerAccount, {
        where: { id: credential.id },
        data: { accountId: customer.id, password: passwordHash },
      });
    } else {
      await create(db, CustomerAccount, {
        data: {
          id: `seed-cust-acct-${String(index).padStart(2, '0')}`,
          customerId: customer.id,
          accountId: customer.id,
          providerId: 'credential',
          password: passwordHash,
        },
      });
    }

    const addressId = `seed-addr-${String(index).padStart(2, '0')}`;
    const existingAddr = await findOne(db, Address, {
      where: { id: addressId },
    });
    if (existingAddr) {
      await update(db, Address, {
        where: { id: addressId },
        data: {
          firstName,
          lastName,
          line1: DEMO_ADDRESS.line1,
          line2: DEMO_ADDRESS.line2,
          city: DEMO_ADDRESS.city,
          state: DEMO_ADDRESS.state,
          postalCode: DEMO_ADDRESS.postalCode,
          country: DEMO_ADDRESS.country,
          phone: customer.phone,
          isDefault: true,
        },
      });
    } else {
      await create(db, Address, {
        data: {
          id: addressId,
          customerId: customer.id,
          firstName,
          lastName,
          line1: DEMO_ADDRESS.line1,
          line2: DEMO_ADDRESS.line2,
          city: DEMO_ADDRESS.city,
          state: DEMO_ADDRESS.state,
          postalCode: DEMO_ADDRESS.postalCode,
          country: DEMO_ADDRESS.country,
          phone: customer.phone,
          isDefault: true,
        },
      });
    }
  }

  console.log(
    `Seeded ${CUSTOMER_NAMES.length} customers (login: customer@bermooda.dev / ${DEMO_CUSTOMER_PASSWORD}).`
  );
}

/**
 * Resolve seeded customers in stable order for dependent modules.
 * @param {import('#/libs/db/client.server.js').Database} db
 */
export async function listSeedCustomers(db) {
  const emails = CUSTOMER_NAMES.map(([first, last], i) =>
    i === 0
      ? 'customer@bermooda.dev'
      : `${first.toLowerCase()}.${last.toLowerCase()}@example.com`
  );
  const customers = await findMany(db, Customer, {
    where: { email: { in: emails } },
    orderBy: { email: 'asc' },
  });
  // Prefer demo login customer first
  customers.sort((a, b) => {
    if (a.email === 'customer@bermooda.dev') return -1;
    if (b.email === 'customer@bermooda.dev') return 1;
    return a.email.localeCompare(b.email);
  });
  return customers;
}
