// app/libs/config/environment.server.js
// The settings the shop starts with, and what is wrong with them. server.js
// checks them before it loads anything else (`./check.server.js`).
//
// A new environment variable goes in docs/configuration.md and .env.example
// (`environment.test.server.js` compares them with the code); it needs an entry
// here only when a missing, example or malformed value is worth a word at start.
//
// Pure and free of app imports, so the check runs before modules that fail on
// a bad setting. Messages name settings, never their values.

import { existsSync } from 'node:fs';
import { dirname } from 'node:path';

/**
 * `stop`: production does not start. `warn`: it starts and logs the problem.
 *
 * @typedef {{ level: 'stop' | 'warn', name: string, message: string }} Problem
 */

/** @typedef {Record<string, string | undefined>} Env */

/** The values .env.example ships for settings the check looks at. */
export const EXAMPLE_VALUES = {
  BETTER_AUTH_SECRET: 'your-secret-key',
  SETUP_TOKEN: 'your-setup-token',
  HEALTH_TOKEN: 'your-health-token',
  GOOGLE_CLIENT_ID: 'your-client-id',
  GOOGLE_CLIENT_SECRET: 'your-client-secret',
  STRIPE_PUBLIC_KEY: 'your-public-key',
  STRIPE_SECRET_KEY: 'your-secret-key',
  STRIPE_WEBHOOK_SECRET: 'your-webhook-secret',
  PAYPAL_CLIENT_ID: 'your-client-id',
  PAYPAL_CLIENT_SECRET: 'your-client-secret',
  PAYPAL_WEBHOOK_ID: 'your-webhook-id',
  TELEGRAM_BOT_TOKEN: 'your-token',
  TELEGRAM_CHAT_ID: 'your-chat-id',
  STORAGE_BUCKET: 'your-bucket-name',
  STORAGE_ACCESS_KEY: 'your-access-key-id',
  STORAGE_SECRET_KEY: 'your-secret-access-key',
  STORAGE_PUBLIC_URL: 'https://your-bucket-name.s3.amazonaws.com',
};

/** better-auth's built-in secret: it refuses it in production too. */
const BETTER_AUTH_DEFAULT_SECRET = 'better-auth-secret-12345678901234567890';

/**
 * Settings that only work together. A feature with none of them set is off,
 * which is fine; one with some missing, or example values, is reported (as
 * "…, so <name> not work").
 */
const FEATURES = [
  {
    name: 'Google sign-in does',
    needs: ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET'],
  },
  {
    name: 'Stripe payments do',
    needs: ['STRIPE_SECRET_KEY', 'STRIPE_PUBLIC_KEY', 'STRIPE_WEBHOOK_SECRET'],
  },
  {
    name: 'PayPal payments do',
    needs: ['PAYPAL_CLIENT_ID', 'PAYPAL_CLIENT_SECRET', 'PAYPAL_WEBHOOK_ID'],
  },
  {
    name: 'image uploads do',
    needs: [
      'STORAGE_ENDPOINT',
      'STORAGE_BUCKET',
      'STORAGE_ACCESS_KEY',
      'STORAGE_SECRET_KEY',
    ],
    optional: ['STORAGE_PUBLIC_URL'],
  },
];

/** What libsql and node-postgres accept in DATABASE_URL. */
const SQLITE_URL = /^(file|libsql|https?|wss?):/i;
const POSTGRES_URL = /^postgres(ql)?:\/\//;
const IN_MEMORY_URL = /^(file:)?:memory:/i;

const LOG_LEVELS = [
  'trace',
  'debug',
  'info',
  'warn',
  'error',
  'fatal',
  'silent',
];

/** A value's surrounding quotes, which `docker run --env-file` keeps. */
const QUOTED = /^(["']).*\1$/;

/** @param {string | undefined} value */
const unquote = (value) => {
  const text = value?.trim() ?? '';
  return QUOTED.test(text) ? text.slice(1, -1) : text;
};

/**
 * Whether a setting still has the value .env.example ships.
 *
 * @param {string} name
 * @param {Env} [env]
 * @returns {boolean}
 */
export function hasExampleValue(name, env = process.env) {
  const example = EXAMPLE_VALUES[name];
  return example !== undefined && unquote(env[name]) === example;
}

/** @param {unknown} value */
function httpUrl(value) {
  const url = typeof value === 'string' ? URL.parse(value.trim()) : null;
  return url && /^https?:$/.test(url.protocol) ? url : null;
}

/**
 * Every problem with the settings of a production shop.
 *
 * @param {Env} env
 * @param {import('./index.js').RootConfig} [rootConfig] - bermooda.config.js
 * @returns {Problem[]}
 */
export function checkSettings(env, rootConfig = {}) {
  /** @type {Problem[]} */
  const problems = [];
  /** @param {string} name @param {string} message */
  const stop = (name, message) =>
    problems.push({ level: 'stop', name, message });
  /** @param {string} name @param {string} message */
  const warn = (name, message) =>
    problems.push({ level: 'warn', name, message });
  /** @param {string} name */
  const isSet = (name) => Boolean(env[name]?.trim());

  checkAuth({ env, isSet, stop, warn });
  checkDatabases({ env, isSet, stop, warn });
  checkSite(rootConfig, { stop, warn });
  checkFeatures({ env, isSet, stop, warn });

  if (isSet('PORT')) {
    const port = Number(env.PORT);
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      warn('PORT', 'is not a port number (1 to 65535), so 3000 is used.');
    }
  }
  if (isSet('TRUST_PROXY')) {
    const proxies = Number(env.TRUST_PROXY);
    if (!Number.isInteger(proxies) || proxies < 0) {
      warn(
        'TRUST_PROXY',
        'is not a number of proxies (0, 1, 2, …), so 1 is used. A wrong number lets clients choose the address rate limits see, or gives all of them the same one.'
      );
    }
  }
  if (env.LOG_LEVEL && !LOG_LEVELS.includes(env.LOG_LEVEL)) {
    warn('LOG_LEVEL', `is not one of ${LOG_LEVELS.join(', ')}; info is used.`);
  }
  return problems;
}

function checkAuth({ env, isSet, stop, warn }) {
  const generate = 'Set it to a random value (`openssl rand -hex 32`).';

  if (!isSet('BETTER_AUTH_SECRET')) {
    // better-auth falls back to these; encrypted plugin settings do not.
    if (isSet('AUTH_SECRET') || isSet('BETTER_AUTH_SECRETS')) {
      warn(
        'BETTER_AUTH_SECRET',
        'is not set. Sign-in uses another secret from the environment, but plugin passwords cannot be stored or read without this one. To keep sessions, set it to that same value.'
      );
    } else {
      stop(
        'BETTER_AUTH_SECRET',
        `is not set. It signs login cookies and encrypts plugin passwords. ${generate}`
      );
    }
  } else if (
    hasExampleValue('BETTER_AUTH_SECRET', env) ||
    unquote(env.BETTER_AUTH_SECRET) === BETTER_AUTH_DEFAULT_SECRET
  ) {
    stop(
      'BETTER_AUTH_SECRET',
      `is an example value that everyone can look up. ${generate} The change signs everyone out, and plugin passwords have to be entered again.`
    );
  } else if (env.BETTER_AUTH_SECRET.trim().length < 32) {
    warn(
      'BETTER_AUTH_SECRET',
      'is shorter than 32 characters, which makes it easier to guess. A new one signs everyone out, and plugin passwords have to be entered again.'
    );
  }

  if (hasExampleValue('SETUP_TOKEN', env)) {
    stop(
      'SETUP_TOKEN',
      `is an example value that everyone can look up, and it protects the shop's setup. ${generate} Or remove it.`
    );
  }
  if (hasExampleValue('HEALTH_TOKEN', env)) {
    warn(
      'HEALTH_TOKEN',
      `is an example value that everyone can look up, so anyone can call /health. ${generate}`
    );
  }
}

function checkDatabases({ env, isSet, stop, warn }) {
  const url = env.DATABASE_URL ?? '';
  const provider = env.DATABASE_PROVIDER?.trim().toLowerCase() ?? '';
  const forcedPostgres = provider === 'postgresql' || provider === 'postgres';

  if (!url.trim()) {
    stop(
      'DATABASE_URL',
      'is not set. Use file:/path/to/shop.db for SQLite or a postgresql:// URL.'
    );
  } else if (QUOTED.test(url)) {
    stop('DATABASE_URL', 'has quotes around it. Remove them.');
  } else if (IN_MEMORY_URL.test(url)) {
    stop(
      'DATABASE_URL',
      'keeps the database in memory, where it is empty at every start. Use a file: or postgresql:// URL.'
    );
  } else if (
    forcedPostgres
      ? SQLITE_URL.test(url)
      : provider === 'sqlite' && POSTGRES_URL.test(url)
  ) {
    stop(
      'DATABASE_PROVIDER',
      'names another database than DATABASE_URL. Remove it: the URL is enough.'
    );
  } else if (
    !forcedPostgres &&
    !SQLITE_URL.test(url) &&
    !POSTGRES_URL.test(url)
  ) {
    stop(
      'DATABASE_URL',
      'is neither a SQLite URL (file:/path/to/shop.db) nor a postgresql:// URL.'
    );
  }
  if (provider && !forcedPostgres && provider !== 'sqlite') {
    warn(
      'DATABASE_PROVIDER',
      'is neither sqlite nor postgresql, so it is ignored.'
    );
  }

  const queue = env.QUEUE_DATABASE_PATH?.trim() ?? '';
  if (!isSet('QUEUE_DATABASE_PATH')) {
    warn(
      'QUEUE_DATABASE_PATH',
      'is not set, so waiting jobs (emails, webhooks) are kept in queue.db in the folder the server starts in. In a container, point it at a volume.'
    );
  } else if (queue === ':memory:') {
    warn(
      'QUEUE_DATABASE_PATH',
      'keeps waiting jobs (emails, webhooks) in memory: a restart loses them.'
    );
  } else if (!queue.startsWith('file:') && !existsSync(dirname(queue))) {
    stop(
      'QUEUE_DATABASE_PATH',
      QUOTED.test(queue)
        ? 'has quotes around it. Remove them.'
        : 'is in a folder that does not exist. Create it, or mount the volume.'
    );
  }
}

function checkSite(rootConfig, { stop, warn }) {
  const baseUrl = rootConfig?.baseUrl;
  const url = httpUrl(baseUrl);
  if (typeof baseUrl !== 'string' || !baseUrl.trim()) {
    stop(
      'baseUrl',
      "is not set in bermooda.config.js. Set it to the shop's public address, for example https://shop.example.com."
    );
  } else if (!url) {
    stop(
      'baseUrl',
      'in bermooda.config.js is not a full address. It has to start with https://.'
    );
  } else {
    const local = /^(localhost$|127\.|\[::1\])/.test(url.hostname);
    if (local) {
      warn(
        'baseUrl',
        'in bermooda.config.js points at this machine, so links in emails and the sitemap only work here.'
      );
    } else if (url.protocol === 'http:') {
      warn(
        'baseUrl',
        'in bermooda.config.js starts with http://, so passwords and login cookies travel unencrypted. Use https://.'
      );
    }
    if (url.pathname !== '/' || url.search || url.hash) {
      warn(
        'baseUrl',
        'in bermooda.config.js has a path, and sign-in does not work below one. Use the domain only.'
      );
    }
  }

  const from = rootConfig?.email?.fromNoReply;
  if (typeof from !== 'string' || !from.trim()) {
    warn(
      'email.fromNoReply',
      'is not set in bermooda.config.js, so emails have no sender address.'
    );
  } else if (/@(?:[\w-]+\.)*example\.(?:com|org|net)\b/i.test(from)) {
    warn(
      'email.fromNoReply',
      'in bermooda.config.js is an example address. Mail servers reject or drop emails from it.'
    );
  }
}

function checkFeatures({ env, isSet, stop, warn }) {
  // The Stripe SDK refuses to load without a key, and the shop loads it always.
  if (!isSet('STRIPE_SECRET_KEY')) {
    stop(
      'STRIPE_SECRET_KEY',
      'is not set, and the shop cannot start without it. A shop that does not use Stripe keeps the value from .env.example.'
    );
  }

  const features = [...FEATURES];
  if (
    env.ERROR_ALERTS_ENABLED !== 'false' &&
    (env.ERROR_ALERT_PROVIDER || 'telegram') === 'telegram'
  ) {
    features.push({
      name: 'error alerts do',
      needs: ['TELEGRAM_BOT_TOKEN', 'TELEGRAM_CHAT_ID'],
      hint: ' To run without them, set ERROR_ALERTS_ENABLED=false.',
    });
  }
  /** @param {string[]} settings @param {string} message */
  const warnAll = (settings, message) => {
    if (settings.length === 0) return;
    const [is, value] =
      settings.length > 1 ? ['are', 'values'] : ['is', 'value'];
    warn(
      settings.join(', '),
      message.replace('{is}', is).replace('{value}', value)
    );
  };
  for (const { name, needs, optional = [], hint = '' } of features) {
    const missing = needs.filter((setting) => !isSet(setting));
    if (missing.length === needs.length && !hint) continue;
    warnAll(
      // Reported above.
      missing.filter((setting) => setting !== 'STRIPE_SECRET_KEY'),
      `{is} not set, so ${name} not work.${hint}`
    );
    warnAll(
      [...needs, ...optional].filter((s) => hasExampleValue(s, env)),
      `{is} still the example {value} from .env.example, so ${name} not work.${hint}`
    );
  }

  if (isSet('PAYPAL_CLIENT_ID') && !isSet('PAYPAL_API_BASE')) {
    warn(
      'PAYPAL_API_BASE',
      "is not set, so PayPal's sandbox is used and no money moves. Live shops set https://api-m.paypal.com."
    );
  }
  if (isSet('KLARNA_API_KEY')) {
    warn(
      'KLARNA_API_KEY',
      'is set, but Klarna is a stub that takes no money. Remove it.'
    );
  }
  for (const setting of ['PAYPAL_API_BASE', 'STORAGE_ENDPOINT']) {
    if (isSet(setting) && !httpUrl(env[setting])) {
      warn(setting, 'is not a full address. It has to start with https://.');
    }
  }
}
