import bcrypt from 'bcryptjs';

import { closeDb, createDb } from '#/libs/db/client.server.js';
import { getDatabaseProvider } from '#/libs/db/provider/index.server.js';
import { Account, ApiKey, User } from '#/libs/db/schema/index.server.js';

import { seedB2b } from './seed/b2b.js';
import { seedCatalog } from './seed/catalog.js';
import { seedChannels } from './seed/channels.js';
import { seedCommerceExtras } from './seed/commerce.js';
import { seedContent } from './seed/content.js';
import { seedCustomers } from './seed/customers.js';
import { seedDiscounts } from './seed/discounts.js';
import { upsertSetting } from './seed/helpers.js';
import { seedInventory } from './seed/inventory.js';
import { seedLoyalty } from './seed/loyalty.js';
import { seedMarketing } from './seed/marketing.js';
import { seedOps } from './seed/ops.js';
import { seedOrders } from './seed/orders.js';
import { seedReviews } from './seed/reviews.js';
import { create, update, upsert } from './seed/rows.js';
import { seedSubscriptionsPos } from './seed/subscriptions-pos.js';

// Seed defaults. Keep in sync with app/core/settings/defaults.js where
// practical.
const DEFAULT_ENABLED_PLUGINS = [];
const DEFAULT_PLUGIN_ORDER = [];
const SETTING_DEFAULTS = {
  defaultCurrency: 'USD',
  currencies: ['USD', 'EUR', 'AUD'],
  defaultLocale: 'en',
  locales: ['en', 'de', 'fr'],
  activeTheme: '@bermooda/theme-default',
  pluginOrder: DEFAULT_PLUGIN_ORDER,
};

if (!process.env.DATABASE_URL) {
  throw new Error('DATABASE_URL is required for seed / cli-bootstrap');
}
const db = createDb();
const minimalSeed =
  process.env.BERMOODA_MINIMAL_SEED === '1' ||
  process.env.BERMOODA_MINIMAL_SEED === 'true';

/**
 * Create a one-time bootstrap API key when none exist.
 * Mirrors app/core/api-keys.
 * @returns {Promise<string|null>} raw key or null when skipped
 */
async function createBootstrapApiKeyIfNeeded() {
  const existing = await db.$count(ApiKey);
  if (existing > 0) {
    console.log(
      'API keys already exist; skipping bootstrap key (use Admin API or UI).'
    );
    return null;
  }

  const { createHash, randomBytes } = await import('node:crypto');
  const rawKey = 'berm_' + randomBytes(32).toString('hex');
  const keyHash = createHash('sha256').update(rawKey).digest('hex');
  const record = await create(db, ApiKey, {
    data: {
      label: 'bootstrap',
      keyHash,
      scopes: JSON.stringify(['admin']),
    },
  });

  console.log('');
  console.log('Bootstrap API key created (shown once — store securely):');
  console.log(`  ${rawKey}`);
  console.log(`  id: ${record.id}`);
  console.log('');
  console.log('Agent / MCP config snippet:');
  console.log(
    JSON.stringify(
      {
        BERMOODA_URL: process.env.BERMOODA_URL || 'http://localhost:3000',
        BERMOODA_API_KEY: rawKey,
      },
      null,
      2
    )
  );
  console.log('');

  try {
    const {
      mkdirSync,
      writeFileSync,
      appendFileSync,
      existsSync,
      readFileSync,
    } = await import('node:fs');
    const { join } = await import('node:path');
    const shopRoot = process.cwd();
    const bermoodaDir = join(shopRoot, '.bermooda');
    mkdirSync(bermoodaDir, { recursive: true });
    writeFileSync(join(bermoodaDir, 'bootstrap-api-key'), `${rawKey}\n`, {
      encoding: 'utf8',
      mode: 0o600,
    });
    console.log(
      'Wrote .bermooda/bootstrap-api-key for CLI `bermooda mcp init`.'
    );

    const envPath = join(shopRoot, '.env');
    if (existsSync(envPath)) {
      const envText = readFileSync(envPath, 'utf8');
      if (!/^BERMOODA_API_KEY=/m.test(envText)) {
        appendFileSync(
          envPath,
          `\n# Bootstrap Admin API key (from seed; rotate in production)\nBERMOODA_API_KEY=${rawKey}\n`
        );
        console.log('Appended BERMOODA_API_KEY to .env');
      }
    }
  } catch (err) {
    console.warn(
      'Could not write bootstrap key file:',
      err instanceof Error ? err.message : err
    );
  }

  return rawKey;
}

async function main() {
  console.log(
    `Seeding database… (provider=${getDatabaseProvider()}${minimalSeed ? ', minimal' : ''})`
  );

  const adminEmail = process.env.SEED_ADMIN_EMAIL ?? 'admin@bermooda.dev';
  const adminPassword = process.env.SEED_ADMIN_PASSWORD ?? 'changeme123!';
  const shopName = process.env.SEED_SHOP_NAME ?? null;
  const passwordHash = await bcrypt.hash(adminPassword, 12);

  const admin = await upsert(db, User, {
    where: { email: adminEmail },
    create: {
      email: adminEmail,
      name: 'Admin',
      emailVerified: true,
      role: 'admin',
      // Skip 2FA until email is configured; enable from Admin → Security.
      twoFactorEnabled: false,
    },
    update: { role: 'admin', emailVerified: true, twoFactorEnabled: false },
  });

  // Keep credential password in sync on re-seed / CLI re-bootstrap.
  // Handle orphaned Account rows (unique on providerId+accountId) from prior
  // DBs, which used the email as accountId. better-auth (>= 1.7) signs in only
  // when a credential account's accountId is the user's id.
  const credential = await db.query.account.findFirst({
    where: {
      OR: [
        { userId: admin.id, providerId: 'credential' },
        { providerId: 'credential', accountId: adminEmail },
      ],
    },
  });
  if (credential) {
    await update(db, Account, {
      where: { id: credential.id },
      data: {
        userId: admin.id,
        accountId: admin.id,
        password: passwordHash,
      },
    });
  } else {
    await create(db, Account, {
      data: {
        userId: admin.id,
        accountId: admin.id,
        providerId: 'credential',
        password: passwordHash,
      },
    });
  }

  console.log(`Admin user: ${admin.email} (id: ${admin.id})`);

  await upsertSetting(db, 'adminSetupComplete', true);
  await upsertSetting(db, 'defaultCurrency', SETTING_DEFAULTS.defaultCurrency);
  await upsertSetting(db, 'currencies', SETTING_DEFAULTS.currencies);
  await upsertSetting(db, 'defaultLocale', SETTING_DEFAULTS.defaultLocale);
  await upsertSetting(db, 'locales', SETTING_DEFAULTS.locales);
  await upsertSetting(db, 'activeTheme', SETTING_DEFAULTS.activeTheme);
  await upsertSetting(db, 'pluginOrder', DEFAULT_PLUGIN_ORDER);
  await upsertSetting(db, 'enabledPlugins', DEFAULT_ENABLED_PLUGINS);

  if (shopName) {
    await upsertSetting(db, 'shopName', shopName);
    console.log(`Shop name setting: ${shopName}`);
  } else {
    await upsertSetting(db, 'shopName', 'Bermooda Demo');
  }

  console.log('Settings seeded.');
  await createBootstrapApiKeyIfNeeded();

  if (minimalSeed) {
    console.log('Minimal seed complete (demo catalog skipped).');
    return;
  }

  // Demo dataset — dependency order matters for FKs.
  await seedCatalog(db);
  await seedContent(db);
  await seedInventory(db);
  await seedChannels(db);
  await seedCustomers(db);
  await seedDiscounts(db);
  await seedOrders(db);
  await seedCommerceExtras(db);
  await seedReviews(db);
  await seedMarketing(db);
  await seedLoyalty(db);
  await seedB2b(db);
  await seedSubscriptionsPos(db, admin.id);
  await seedOps(db, {
    adminEmail: admin.email,
    adminUserId: admin.id,
  });

  console.log('Seed complete.');
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => closeDb(db));
