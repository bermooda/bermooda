import { globSync, readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

import { expect } from 'remix/assert';

import {
  checkSettings,
  EXAMPLE_VALUES,
  hasExampleValue,
} from '#/libs/config/environment.server.js';

const SECRET =
  'f3a9c1d27be84560aa1e9b7c5d2f8e4096b1c7d3e5f2a8b4c6d0e1f3a5b7c9d1';

/** A production shop with nothing to complain about. */
const GOOD_ENV = {
  NODE_ENV: 'production',
  DATABASE_URL: 'file:/data/sqlite.db',
  QUEUE_DATABASE_PATH: './queue.db',
  BETTER_AUTH_SECRET: SECRET,
  STRIPE_SECRET_KEY: 'sk_live_1',
  STRIPE_PUBLIC_KEY: 'pk_live_1',
  STRIPE_WEBHOOK_SECRET: 'whsec_1',
  ERROR_ALERTS_ENABLED: 'false',
};
const GOOD_CONFIG = {
  baseUrl: 'https://shop.test',
  email: { fromNoReply: 'Shop <hello@shop.test>' },
};

/** `['stop SETTING', …]` for the good settings with some changed. */
function check(env = {}, config = {}) {
  return checkSettings(
    { ...GOOD_ENV, ...env },
    { ...GOOD_CONFIG, ...config }
  ).map(({ level, name }) => `${level} ${name}`);
}

describe('checkSettings', () => {
  it('has nothing to say about good settings', () => {
    expect(check()).toEqual([]);
    expect(check({ DATABASE_URL: 'postgresql://db/shop' })).toEqual([]);
    expect(
      check({
        DATABASE_URL: 'postgres://db/shop',
        DATABASE_PROVIDER: 'postgresql',
      })
    ).toEqual([]);
    expect(check({ DATABASE_URL: 'libsql://shop.turso.io' })).toEqual([]);
    expect(
      check({ PORT: '8080', TRUST_PROXY: '0', LOG_LEVEL: 'warn' })
    ).toEqual([]);
    expect(check({}, { baseUrl: 'https://shop.test/' })).toEqual([]);
  });

  it('accepts a libpq connection string when the provider is set', () => {
    expect(
      check({
        DATABASE_URL: '/var/run/postgresql shop',
        DATABASE_PROVIDER: 'postgresql',
      })
    ).toEqual([]);
  });

  it('reports every missing setting at once', () => {
    expect(
      checkSettings({}, {}).map(({ level, name }) => `${level} ${name}`)
    ).toEqual([
      'stop BETTER_AUTH_SECRET',
      'stop DATABASE_URL',
      'warn QUEUE_DATABASE_PATH',
      'stop baseUrl',
      'warn email.fromNoReply',
      'stop STRIPE_SECRET_KEY',
      'warn TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID',
    ]);
  });

  for (const [title, env, expected] of [
    ['a blank secret', { BETTER_AUTH_SECRET: '  ' }, 'stop BETTER_AUTH_SECRET'],
    [
      'the example secret',
      { BETTER_AUTH_SECRET: 'your-secret-key' },
      'stop BETTER_AUTH_SECRET',
    ],
    [
      'the example secret in quotes',
      { BETTER_AUTH_SECRET: '"your-secret-key"' },
      'stop BETTER_AUTH_SECRET',
    ],
    [
      "better-auth's own default secret",
      { BETTER_AUTH_SECRET: 'better-auth-secret-12345678901234567890' },
      'stop BETTER_AUTH_SECRET',
    ],
    [
      'a short secret',
      { BETTER_AUTH_SECRET: SECRET.slice(0, 31) },
      'warn BETTER_AUTH_SECRET',
    ],
    [
      "a secret only under better-auth's other name",
      { BETTER_AUTH_SECRET: undefined, AUTH_SECRET: SECRET },
      'warn BETTER_AUTH_SECRET',
    ],
    [
      'the example setup token',
      { SETUP_TOKEN: 'your-setup-token' },
      'stop SETUP_TOKEN',
    ],
    [
      'the example health token',
      { HEALTH_TOKEN: 'your-health-token' },
      'warn HEALTH_TOKEN',
    ],
    [
      'a path as database URL',
      { DATABASE_URL: './shop.db' },
      'stop DATABASE_URL',
    ],
    [
      'another database',
      { DATABASE_URL: 'mysql://db/shop' },
      'stop DATABASE_URL',
    ],
    [
      'a quoted database URL',
      { DATABASE_URL: '"file:./shop.db"' },
      'stop DATABASE_URL',
    ],
    [
      'an in-memory database',
      { DATABASE_URL: ':memory:' },
      'stop DATABASE_URL',
    ],
    [
      'Postgres with a SQLite URL',
      { DATABASE_PROVIDER: 'postgresql' },
      'stop DATABASE_PROVIDER',
    ],
    [
      'SQLite with a Postgres URL',
      { DATABASE_PROVIDER: 'sqlite', DATABASE_URL: 'postgresql://db/shop' },
      'stop DATABASE_PROVIDER',
    ],
    [
      'an unknown provider',
      { DATABASE_PROVIDER: 'mysql' },
      'warn DATABASE_PROVIDER',
    ],
    [
      'a queue in memory',
      { QUEUE_DATABASE_PATH: ':memory:' },
      'warn QUEUE_DATABASE_PATH',
    ],
    [
      'a queue in a missing folder',
      { QUEUE_DATABASE_PATH: '/missing-folder/queue.db' },
      'stop QUEUE_DATABASE_PATH',
    ],
    ['a wrong port', { PORT: '99999' }, 'warn PORT'],
    ['a wrong proxy count', { TRUST_PROXY: 'true' }, 'warn TRUST_PROXY'],
    ['an unknown log level', { LOG_LEVEL: 'verbose' }, 'warn LOG_LEVEL'],
    [
      'no Stripe key',
      { STRIPE_SECRET_KEY: undefined },
      'stop STRIPE_SECRET_KEY',
    ],
    [
      'Stripe without a webhook secret',
      { STRIPE_WEBHOOK_SECRET: '' },
      'warn STRIPE_WEBHOOK_SECRET',
    ],
    [
      'half of Google sign-in',
      { GOOGLE_CLIENT_ID: 'id' },
      'warn GOOGLE_CLIENT_SECRET',
    ],
    [
      'an example image address',
      {
        STORAGE_ENDPOINT: 'https://s3.test',
        STORAGE_BUCKET: 'media',
        STORAGE_ACCESS_KEY: 'key',
        STORAGE_SECRET_KEY: 'secret',
        STORAGE_PUBLIC_URL: EXAMPLE_VALUES.STORAGE_PUBLIC_URL,
      },
      'warn STORAGE_PUBLIC_URL',
    ],
    [
      "PayPal's sandbox",
      {
        PAYPAL_CLIENT_ID: 'id',
        PAYPAL_CLIENT_SECRET: 'secret',
        PAYPAL_WEBHOOK_ID: 'webhook',
      },
      'warn PAYPAL_API_BASE',
    ],
    [
      'PayPal without a webhook id',
      {
        PAYPAL_CLIENT_ID: 'id',
        PAYPAL_CLIENT_SECRET: 'secret',
        PAYPAL_API_BASE: 'https://api-m.paypal.com',
      },
      'warn PAYPAL_WEBHOOK_ID',
    ],
    ['the Klarna stub', { KLARNA_API_KEY: 'key' }, 'warn KLARNA_API_KEY'],
    [
      'alerts without a Telegram bot',
      { ERROR_ALERTS_ENABLED: undefined },
      'warn TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID',
    ],
  ]) {
    it(`reports ${title}`, () => {
      expect(check(env)).toEqual([expected]);
    });
  }

  for (const [title, config, expected] of [
    ['no baseUrl', { baseUrl: undefined }, 'stop baseUrl'],
    ['a baseUrl without a scheme', { baseUrl: 'shop.test' }, 'stop baseUrl'],
    ['another scheme', { baseUrl: 'ftp://shop.test' }, 'stop baseUrl'],
    ['a local baseUrl', { baseUrl: 'http://localhost:3000' }, 'warn baseUrl'],
    ['a baseUrl over HTTP', { baseUrl: 'http://shop.test' }, 'warn baseUrl'],
    [
      'a baseUrl with a path',
      { baseUrl: 'https://shop.test/store' },
      'warn baseUrl',
    ],
    ['no sender', { email: {} }, 'warn email.fromNoReply'],
    [
      'the example sender',
      { email: { fromNoReply: 'bermooda <noreply@example.com>' } },
      'warn email.fromNoReply',
    ],
  ]) {
    it(`reports ${title}`, () => {
      expect(check({}, config)).toEqual([expected]);
    });
  }

  it('never repeats a value', () => {
    const env = Object.fromEntries(
      Object.keys(GOOD_ENV).map((name) => [name, `leak-${name}`])
    );
    const problems = checkSettings(
      {
        ...env,
        ...Object.fromEntries(
          ['PORT', 'TRUST_PROXY', 'LOG_LEVEL', 'DATABASE_PROVIDER'].map(
            (name) => [name, `leak-${name}`]
          )
        ),
        QUEUE_DATABASE_PATH: '/leak-folder/queue.db',
        STORAGE_ENDPOINT: 'leak-endpoint',
        PAYPAL_API_BASE: 'leak-paypal',
      },
      { baseUrl: 'leak-base', email: { fromNoReply: 'leak@example.com' } }
    );
    expect(problems.length).toBeGreaterThan(9);
    for (const { message } of problems) {
      expect(message.includes('leak')).toBe(false);
    }
  });
});

const read = (path) => readFileSync(path, 'utf8');

/** Development tools and the test setup: not settings of a shop. */
const TOOLING = [
  'ADMIN_VISUAL_BASE',
  'DEMO_BASE_URL',
  'DEMO_PRODUCT_ID',
  'HTTP_CONTRACT_BASE',
  'NODE_TEST_CONTEXT',
  'UI_VISUAL_BASE',
];
/** Read by a published plugin, not by this repository. */
const PLUGIN_VARIABLES = ['MEILISEARCH_API_KEY', 'MEILISEARCH_HOST'];

/** Every environment variable the shop's own code reads from `process.env`. */
function variablesInCode() {
  const files = globSync([
    'server.js',
    'db/*.js',
    'app/**/*.{js,jsx}',
    'scripts/**/*.{js,mjs}',
  ]).filter(
    (path) =>
      !/node_modules|\.test\.|^app\/test\/|^scripts\/fixtures\/|^app\/(themes|plugins)\/[^/]+\//.test(
        path
      )
  );
  const names = new Set();
  for (const file of files) {
    const code = read(file);
    for (const [, name] of code.matchAll(/process\.env\??\.(\w+)/g)) {
      names.add(name);
    }
    for (const [, key] of code.matchAll(/process\.env(?:\?\.)?\[([^\]]+)\]/g)) {
      const literal =
        /^['"](\w+)['"]$/.exec(key)?.[1] ??
        new RegExp(`const ${key} =\\s*['"](\\w+)['"]`).exec(code)?.[1];
      if (!literal) throw new Error(`${file}: cannot tell what [${key}] reads`);
      names.add(literal);
    }
  }
  return [...names].filter((name) => !TOOLING.includes(name)).sort();
}

/** The variables docs/configuration.md has a row for, by section. */
function documentedVariables() {
  const sections = read('docs/configuration.md')
    .split('## Environment variables')[1]
    .split('\n## ')[0]
    .split('\n### ')
    .slice(1);
  return sections.flatMap((section) =>
    [...section.matchAll(/^\| `(\w+)`/gm)].map(([, name]) => ({
      name,
      section: section.split('\n')[0],
    }))
  );
}

/** `[name, value, active]` for every line of .env.example, commented or not. */
const exampleLines = [
  ...read('.env.example').matchAll(/^(# )?([A-Z][A-Z0-9_]+)=(.*)$/gm),
].map(([, comment, name, value]) => ({ name, value, active: !comment }));

describe('documented settings', () => {
  it('docs/configuration.md has a row for exactly what the code reads', () => {
    expect(
      documentedVariables()
        .map(({ name }) => name)
        .sort()
    ).toEqual([...variablesInCode(), ...PLUGIN_VARIABLES].sort());
  });

  it('.env.example lists every setting of the server', () => {
    // NODE_ENV comes from the start script; BERMOODA_URL is the one script
    // variable that belongs in a shop's .env.
    const expected = documentedVariables()
      .filter(({ section }) => section !== 'Seed and setup scripts')
      .map(({ name }) => name)
      .filter((name) => name !== 'NODE_ENV');
    expect(exampleLines.map(({ name }) => name).sort()).toEqual(
      [...expected, 'BERMOODA_URL'].sort()
    );
  });

  it('the check knows the example values .env.example turns on', () => {
    for (const { name, value, active } of exampleLines) {
      if (name in EXAMPLE_VALUES || (active && value.includes('your-'))) {
        expect({ name, value }).toEqual({ name, value: EXAMPLE_VALUES[name] });
      }
    }
    expect(hasExampleValue('HEALTH_TOKEN', { HEALTH_TOKEN: SECRET })).toBe(
      false
    );
  });

  it('.env.example has no quotes, which docker run --env-file keeps', () => {
    for (const { name, value } of exampleLines) {
      expect(`${name} ${/^["']/.test(value)}`).toBe(`${name} false`);
    }
  });
});
