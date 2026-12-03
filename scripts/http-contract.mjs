#!/usr/bin/env node
/**
 * HTTP contract snapshot for the non-UI surfaces (REST APIs, webhooks, auth,
 * locale/currency endpoints, health/robots/sitemap). Phase 0 guardrail of the
 * Remix v3 migration (docs/superpowers/plans/2026-12-03-remix-v3-migration.md):
 * routes move from React Router to Remix handlers, and their responses must
 * keep the same contract.
 *
 * A contract is, per request: status, media type, redirect target, `Allow`,
 * the names of cookies set, and the JSON *shape* (keys and value types, not
 * values). Shapes depend on seeded data, so record and verify against a
 * freshly seeded database (`npm run prisma:reset` + `npm run seed`).
 *
 * Usage (server running, e.g. `npx react-router-serve ./build/server/index.js`):
 *   node scripts/http-contract.mjs record [--base http://localhost:3000]
 *   node scripts/http-contract.mjs verify [--base http://localhost:4400] [--origin http://localhost:3000]
 *
 * Both commands create a temporary admin API key directly in the local SQLite
 * database (DATABASE_URL must be `file:…`), and delete it when done.
 * The snapshot lives in test/contract/http-contract.snapshot.json.
 */
import { createHash, randomBytes } from 'node:crypto';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SNAPSHOT = path.join(ROOT, 'test/contract/http-contract.snapshot.json');

// ---------------------------------------------------------------------------
// Pure helpers (exported for tests)
// ---------------------------------------------------------------------------

/**
 * Type skeleton of a JSON value: objects keep sorted keys, arrays keep the
 * shape of their first element, scalars become their type name.
 *
 * @param {unknown} value
 * @returns {unknown}
 */
export function shapeOf(value) {
  if (value === null) return 'null';
  if (Array.isArray(value)) return value.length ? [shapeOf(value[0])] : [];
  if (typeof value === 'object') {
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((k) => [k, shapeOf(value[k])])
    );
  }
  return typeof value;
}

/**
 * Finds the first array of objects anywhere in a JSON body (breadth first).
 *
 * @param {unknown} json
 * @returns {Record<string, unknown>[] | null}
 */
export function firstObjectArray(json) {
  const queue = [json];
  while (queue.length) {
    const node = queue.shift();
    if (Array.isArray(node)) {
      if (
        node.length &&
        node[0] &&
        typeof node[0] === 'object' &&
        !Array.isArray(node[0])
      )
        return node;
    } else if (node && typeof node === 'object') {
      queue.push(...Object.values(node));
    }
  }
  return null;
}

/**
 * Differences between two recorded contracts, as human-readable lines.
 *
 * @param {Record<string, any>} expected
 * @param {Record<string, any>} actual
 * @returns {string[]}
 */
export function diffContract(expected, actual) {
  const out = [];
  for (const key of new Set([
    ...Object.keys(expected),
    ...Object.keys(actual),
  ])) {
    const a = JSON.stringify(expected[key]);
    const b = JSON.stringify(actual[key]);
    if (a !== b)
      out.push(`${key}: expected ${a?.slice(0, 200)} got ${b?.slice(0, 200)}`);
  }
  return out;
}

// ---------------------------------------------------------------------------
// Cases
// ---------------------------------------------------------------------------

/**
 * GET routes discovered from app/routes.js under the JSON/text surfaces.
 *
 * @returns {Promise<string[]>}
 */
async function discoverGetPatterns() {
  const { default: config } = await import(path.join(ROOT, 'app/routes.js'));
  /** @type {string[]} */
  const out = [];
  const walk = (entries, parent) => {
    for (const entry of entries) {
      const full = [parent, entry.index ? '' : (entry.path ?? '')]
        .filter(Boolean)
        .join('/');
      if (
        entry.path != null &&
        /^(api\/(v1|admin\/v1)\/|sitemap\.xml$|robots\.txt$)/.test(full)
      ) {
        out.push(`/${full}`);
      }
      if (entry.children) walk(entry.children, full);
    }
  };
  walk(config, '');
  return [...new Set(out)]
    .filter((p) => !/\/setup/.test(p)) // setup endpoints are covered explicitly
    .filter((p) => !/\/(documents|invoice|packing-slip|export)/.test(p)) // binary downloads
    .sort(
      (a, b) => a.split('/').length - b.split('/').length || a.localeCompare(b)
    );
}

/**
 * Curated non-GET and negative cases. `path` may reference values captured by
 * earlier cases as `{name}`; `capture` stores values from this response.
 *
 * @type {Array<{ name: string, method: string, path: string, auth?: 'admin' | 'bad', headers?: Record<string,string>, body?: unknown, form?: Record<string,string>, capture?: (json: any) => Record<string, unknown> }>}
 */
const CURATED = [
  { name: 'admin api: no key', method: 'GET', path: '/api/admin/v1/products' },
  {
    name: 'admin api: bad key',
    method: 'GET',
    path: '/api/admin/v1/products',
    auth: 'bad',
  },
  // Not covered: POST /api/admin/v1/products with `{}` returns 201 and creates
  // a product (no validation), so it can't be part of a repeatable snapshot.
  {
    name: 'admin api: unknown product',
    method: 'GET',
    path: '/api/admin/v1/products/does-not-exist',
    auth: 'admin',
  },
  {
    name: 'setup: no token',
    method: 'POST',
    path: '/api/admin/v1/setup/admin',
    body: {},
  },
  { name: 'setup: status', method: 'GET', path: '/api/admin/v1/setup' },
  {
    name: 'cart: create',
    method: 'POST',
    path: '/api/v1/cart',
    body: { currency: 'USD' },
    capture: (json) => ({ cartToken: json?.cart?.token ?? json?.token }),
  },
  { name: 'cart: read', method: 'GET', path: '/api/v1/cart/{cartToken}' },
  {
    name: 'cart: invalid line',
    method: 'POST',
    path: '/api/v1/cart/{cartToken}/lines',
    body: {},
  },
  {
    name: 'cart: unknown line',
    method: 'DELETE',
    path: '/api/v1/cart/{cartToken}/lines/does-not-exist',
  },
  {
    name: 'cart: unknown token',
    method: 'GET',
    path: '/api/v1/cart/does-not-exist',
  },
  {
    name: 'checkout: invalid body',
    method: 'POST',
    path: '/api/v1/checkout',
    body: {},
  },
  {
    name: 'addresses: invalid body',
    method: 'POST',
    path: '/api/v1/addresses/validate',
    body: {},
  },
  {
    name: 'catalog: bad page param',
    method: 'GET',
    path: '/api/v1/catalog?page=abc&limit=-1',
  },
  {
    name: 'webhooks: unknown provider',
    method: 'POST',
    path: '/webhooks/does-not-exist',
    body: {},
  },
  { name: 'webhooks: wrong method', method: 'GET', path: '/webhooks/stripe' },
  {
    name: 'webhooks: stripe unsigned',
    method: 'POST',
    path: '/webhooks/stripe',
    body: { type: 'ping' },
  },
  {
    name: 'set-locale',
    method: 'POST',
    path: '/api/set-locale',
    form: { locale: 'de', redirectTo: '/cart' },
  },
  {
    name: 'set-locale: invalid',
    method: 'POST',
    path: '/api/set-locale',
    form: { locale: 'xx' },
  },
  {
    name: 'set-currency',
    method: 'POST',
    path: '/api/set-currency',
    form: { currency: 'EUR', redirectTo: '/cart' },
  },
  {
    name: 'admin auth: session (anonymous)',
    method: 'GET',
    path: '/admin/auth/get-session',
  },
  {
    name: 'customer auth: session (anonymous)',
    method: 'GET',
    path: '/account/auth/get-session',
  },
  {
    name: 'customer auth: bad sign-in',
    method: 'POST',
    path: '/account/auth/sign-in/email',
    headers: { origin: '{origin}' },
    body: { email: 'nobody@example.com', password: 'wrong-password' },
  },
  { name: 'health: no token', method: 'GET', path: '/health' },
  {
    name: 'health: token',
    method: 'GET',
    path: '/health',
    headers: { 'x-health-token': '{healthToken}' },
  },
];

// ---------------------------------------------------------------------------
// Runner
// ---------------------------------------------------------------------------

/**
 * Creates a random admin API key in the local SQLite DB.
 *
 * @returns {Promise<{ key: string, cleanup: () => Promise<void> }>}
 */
export async function provisionApiKey() {
  const url = process.env.DATABASE_URL ?? 'file:./prisma/dev.db';
  if (!url.startsWith('file:')) {
    throw new Error(
      'http-contract only provisions keys in a local SQLite database (DATABASE_URL=file:…)'
    );
  }
  const { default: Database } = await import('better-sqlite3');
  const file = path.resolve(
    ROOT,
    url.slice('file:'.length).replace(/^\.\//, '')
  );
  const db = new Database(file);
  const key = `berm_${randomBytes(32).toString('hex')}`;
  const id = `httpcontract${randomBytes(8).toString('hex')}`;
  const now = new Date().toISOString().replace('Z', '+00:00'); // Prisma's SQLite DateTime text format
  db.prepare(
    'INSERT INTO ApiKey (id, label, keyHash, scopes, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?, ?)'
  ).run(
    id,
    'http-contract (temporary)',
    createHash('sha256').update(key).digest('hex'),
    '["admin"]',
    now,
    now
  );
  return {
    key,
    async cleanup() {
      db.prepare('DELETE FROM ApiKey WHERE id = ?').run(id);
      db.close();
    },
  };
}

/**
 * @param {Response} res
 * @returns {Promise<Record<string, unknown>>}
 */
async function contractOf(res, base) {
  const mediaType =
    (res.headers.get('content-type') ?? '').split(';')[0].trim() || null;
  const location = res.headers.get('location');
  const cookies = res.headers
    .getSetCookie()
    .map((c) => c.split('=')[0])
    .sort();
  const text = await res.text();
  /** @type {unknown} */
  let shape = null;
  let json;
  if (mediaType === 'application/json' && text) {
    try {
      json = JSON.parse(text);
      shape = shapeOf(json);
    } catch {
      shape = 'invalid-json';
    }
  } else if (text) {
    shape = `${mediaType ?? 'unknown'} body`;
  }
  return {
    contract: {
      status: res.status,
      mediaType,
      location: location ? location.replace(base, '') : null,
      allow: res.headers.get('allow'),
      cookies,
      shape,
    },
    json,
  };
}

/** @param {Record<string, string>} flags */
async function runAll(flags) {
  const base = (
    flags.base ??
    process.env.HTTP_CONTRACT_BASE ??
    'http://localhost:3000'
  ).replace(/\/$/, '');
  const { key, cleanup } = await provisionApiKey();
  /** @type {Record<string, string>} */
  const vars = {
    base,
    // better-auth only trusts the configured baseUrl; pass --origin when the
    // server under test listens elsewhere (e.g. a spike on another port).
    origin: flags.origin ?? base,
    healthToken: process.env.HEALTH_TOKEN ?? '',
  };
  /** @type {Record<string, Record<string, unknown>>} */
  const results = {};

  const send = async ({ method, path: p, auth, headers = {}, body, form }) => {
    const url =
      base +
      p.replace(/\{(\w+)\}/g, (_, v) => encodeURIComponent(vars[v] ?? ''));
    const h = Object.fromEntries(
      Object.entries(headers).map(([k, v]) => [
        k,
        v.replace(/\{(\w+)\}/g, (_, n) => vars[n] ?? ''),
      ])
    );
    if (auth === 'admin') h.authorization = `Bearer ${key}`;
    if (auth === 'bad') h.authorization = 'Bearer berm_not_a_real_key';
    let payload;
    if (form) {
      payload = new URLSearchParams(form);
    } else if (body !== undefined) {
      payload = JSON.stringify(body);
      h['content-type'] = 'application/json';
    }
    return fetch(url, {
      method,
      headers: h,
      body: payload,
      redirect: 'manual',
    });
  };

  try {
    // Discovered GET routes: resolve params from the parent list response.
    /** @type {Map<string, unknown>} list path → first item */
    const firstItems = new Map();
    for (const pattern of await discoverGetPatterns()) {
      const auth = pattern.startsWith('/api/admin/') ? 'admin' : undefined;
      let concrete = pattern;
      const params = [...pattern.matchAll(/:(\w+)/g)];
      if (params.length) {
        const parent = pattern.slice(0, pattern.indexOf(`/:${params[0][1]}`));
        const item = /** @type {Record<string, unknown> | undefined} */ (
          firstItems.get(parent)
        );
        const value =
          item?.[params[0][1]] ?? item?.id ?? item?.handle ?? item?.slug;
        if (params.length > 1 || value == null) {
          results[`GET ${pattern}`] = { skipped: 'no fixture for params' };
          continue;
        }
        concrete = pattern.replace(
          `:${params[0][1]}`,
          encodeURIComponent(String(value))
        );
      }
      const res = await send({ method: 'GET', path: concrete, auth });
      const { contract, json } = await contractOf(res, base);
      results[`GET ${pattern}`] = contract;
      const list = firstObjectArray(json);
      if (list) firstItems.set(pattern, list[0]);
    }

    for (const c of CURATED) {
      const res = await send(c);
      const { contract, json } = await contractOf(res, base);
      results[`${c.name} — ${c.method} ${c.path}`] = contract;
      if (c.capture) Object.assign(vars, c.capture(json));
    }
  } finally {
    await cleanup();
  }
  return results;
}

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------

/** @param {string[]} argv */
function parseFlags(argv) {
  /** @type {Record<string, string>} */
  const flags = {};
  for (let i = 0; i < argv.length; i += 2)
    flags[argv[i].replace(/^--/, '')] = argv[i + 1];
  return flags;
}

async function main() {
  const [command, ...rest] = process.argv.slice(2);
  const flags = parseFlags(rest);
  if (command === 'record') {
    const results = await runAll(flags);
    await mkdir(path.dirname(SNAPSHOT), { recursive: true });
    await writeFile(SNAPSHOT, `${JSON.stringify(results, null, 2)}\n`);
    const skipped = Object.values(results).filter((r) => r.skipped).length;
    console.log(
      `Recorded ${Object.keys(results).length} contracts (${skipped} skipped) → ${path.relative(ROOT, SNAPSHOT)}`
    );
  } else if (command === 'verify') {
    const expected = JSON.parse(await readFile(SNAPSHOT, 'utf8'));
    const actual = await runAll(flags);
    let failures = 0;
    for (const name of new Set([
      ...Object.keys(expected),
      ...Object.keys(actual),
    ])) {
      const diffs = diffContract(expected[name] ?? {}, actual[name] ?? {});
      if (diffs.length) {
        failures++;
        console.log(`FAIL ${name}\n  ${diffs.join('\n  ')}`);
      }
    }
    console.log(
      `${Object.keys(expected).length - failures}/${Object.keys(expected).length} contracts unchanged`
    );
    if (failures) process.exitCode = 1;
  } else {
    console.error(
      'Usage: http-contract.mjs record|verify [--base URL]  (see file header)'
    );
    process.exitCode = 2;
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
