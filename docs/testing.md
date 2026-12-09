# Testing

## Overview

Bermooda's tests run on Node's test runner (`node --test`), with `describe`/`it` and `mock` from `node:test` and `expect` from `remix/assert`. They moved from Vitest in Remix v3 Phase 7 ([plan](superpowers/plans/2026-12-03-remix-v3-migration.md)). The `.server` suffix marks tests of server-only modules; it does not select an environment.

The philosophy is to test behavior through mocks and factories rather than hitting real databases. Prisma is mocked at the module level in server tests, keeping them fast and deterministic. A DB-per-worker pattern is available for integration tests that require a real SQLite instance.

---

## Writing tests

Each test file runs in its own process (`scripts/test.mjs`). A test file looks like this:

```js
import { describe, it } from 'node:test';
import { expect } from 'remix/assert';

import { fn, makePrismaMock, mockModule } from '#/test/helpers/mock.js';

const db = makePrismaMock(['cart']);
await mockModule('#/libs/prisma.server.js', { default: db });

// Mocks apply to later imports only: import what they affect afterwards.
const { getCart } = await import('#/core/cart/index.server.js');

describe('getCart', () => {
  it('reads the cart', async () => {
    db.cart.findUnique.mockResolvedValue({ id: 'c1' });
    expect(await getCart('c1')).toEqual({ id: 'c1' });
    expect(db.cart.findUnique).toHaveBeenCalledTimes(1);
  });
});
```

- `mockModule(specifier, exports)` replaces a module of the app like `vi.mock` with a factory: the real module is not evaluated, and the exports `exports` leaves out are `undefined` (their names are read from its source, since ESM checks imported names). `{ actual: true }` keeps the real ones, like a factory that spreads `importOriginal()`. A package or builtin always keeps its real exports.
- A CommonJS package is one `module.exports` object: `mockModule('nodemailer', { default: { createTransport } })` merges `default` with the named exports.
- With `{ actual: true }`, the real module and the modules it imports load when `mockModule` is called. A later mock does not reach modules already loaded, so mock a module before any `{ actual: true }` module that imports it.
- `spyOn(object, method)` replaces a method of an object (not of an ESM namespace) with an `fn()` that calls the original; `restoreAllMocks()` puts it back. `resetAllMocks()` also resets implementations.
- Import a module that mocks with top-level `await` (such as `#/libs/auth/test-setup.server.js`) with `await import()` before the modules under test: sibling static imports do not wait for it.
- `fn()` mocks have `mockResolvedValue`, `mockReturnValue`, `mockRejectedValue`, their `*Once` forms (queued for the next calls, in order) and `mockImplementation`. Read calls as `spy.mock.calls[i].arguments`; `spy.mock.invocationCallOrder` orders calls across mocks. Importing the helper clears every `fn()` call history after each test.
- `expect` from `remix/assert` is strict (`undefined` properties and prototypes count) and has no `expect.any`, `toHaveBeenCalledOnce` (use `toHaveBeenCalledTimes(1)`) or nested `expect.objectContaining`. For partial matches use `#/test/helpers/expect.js`: `expectCalledWith(spy, match.objectContaining({ id: 'c1' }), match.any(String))`, `expectEqual`, `expectMatchObject`, `expectNthCalledWith`, `expectLastCalledWith`, and `matching(…)` for `toThrow()`.
- ESM has no `vi.resetModules()` and its exports cannot be spied on: `importFresh(specifier)` evaluates a module again (not its imports), and a function to spy on is mocked with `mockModule(…, { actual: true })` (`fn(real.someExport)` keeps the real behavior until a test changes it). `stubEnv`/`unstubAllEnvs` change `process.env`.
- `it.each` does not exist: loop over the rows and call `it` per row.
- `app/test/global-setup.js` runs once before the files: it sets `NODE_ENV=test` (unless set) and gives each test file its own in-memory queue database.

---

## File Naming Conventions

| Pattern                    | Environment | Purpose                                               |
| -------------------------- | ----------- | ----------------------------------------------------- |
| `app/**/*.test.js`         | Node        | Unit tests for pure logic and utilities               |
| `app/**/*.test.jsx`        | Node        | Unit tests for JSX (`remix/component`)                |
| `app/**/*.test.server.js`  | Node        | Server-side tests: Prisma services, loaders, adapters |
| `app/**/*.test.server.jsx` | Node        | Server-side tests that render JSX (pages, emails)     |

Server tests use the `.test.server.js` / `.test.server.jsx` suffix, like the server-only modules they cover.

**Colocation:** place each test next to the module it covers. Named modules are
wrapped into a folder with an `index` entry so the test mirrors that name:

```
app/utils/slugify.js + slugify.test.js
  → app/utils/slugify/index.js + index.test.js

app/libs/error.server.js + error.server.test.js
  → app/libs/error/index.server.js + index.test.server.js
```

Dynamic-segment and layout route modules keep their filenames; tests sit beside
them (`$provider.test.js`, `_signed-in-layout.test.js`).

**Examples:**

```
app/core/cart/index.test.server.js              # Mirrors index.server.js — Prisma mock, Node env
app/core/cart/lines/index.test.js               # Pure logic, node:test
app/ui/public/icons/icons.test.server.jsx       # Remix components rendered to HTML, Node
app/routes/webhooks/$provider.test.js           # Route handler through fetchApp
```

---

## Running Tests

| Command                 | Description                                       |
| ----------------------- | ------------------------------------------------- |
| `npm run test`          | Run all tests once                                |
| `npm run test:watch`    | Watch mode — re-runs on file change               |
| `npm run test:coverage` | Run all tests with the `app/core` coverage report |

Paths narrow the run to the test files under them, and other arguments go to `node --test` (write a flag's value with `=`): `npm run test -- app/core/cart`, `npm run test -- app/emails --test-update-snapshots`, `npm run test -- --test-name-pattern=checkout`.

---

## Test Setup

`node --test` runs each file with `remix/node-tsx` (JSX) and the Node loader hooks of `npm start` (`scripts/node-loader/`), after `app/test/global-setup.js`:

- `NODE_ENV=test` unless it is set, so the app does not start the development asset watcher or the pretty logger
- Each test file gets its own in-memory queue database (`QUEUE_DATABASE_PATH=:memory:`)

Importing `#/test/helpers/mock.js` clears every `fn()` call history after each test, so calls never bleed between tests.

`#/*` maps to `./app/*` through the `imports` field of `package.json`, as in the application:

```js
import { summarizeCartLines } from '#/core/cart/lines/index.js';
```

---

## Factories

Factories live in `app/test/factories/`. Each factory returns a complete, valid shape with sensible defaults. Pass an overrides object to customize specific fields.

```js
import { makeUser } from '#test/factories/user.js';

const user = makeUser({ role: 'ADMIN' });
```

| Factory                   | File          | Shape                                                  |
| ------------------------- | ------------- | ------------------------------------------------------ |
| `makeUser(overrides)`     | `user.js`     | `{ id, email, emailVerified, name, role }`             |
| `makeCustomer(overrides)` | `customer.js` | Customer shape                                         |
| `makeProduct(overrides)`  | `product.js`  | `{ id, variants[], media[], categories[], options[] }` |
| `makeVariant(overrides)`  | `variant.js`  | Variant shape                                          |
| `makeCart(overrides)`     | `cart.js`     | Cart shape                                             |
| `makeCartLine(overrides)` | `cart.js`     | CartLine shape                                         |
| `makeOrder(overrides)`    | `order.js`    | Order shape                                            |
| `makeSetting(overrides)`  | `setting.js`  | Setting shape                                          |

Factories compose naturally. Build a cart with a specific product:

```js
const variant = makeVariant({ price: 2999 });
const product = makeProduct({ variants: [variant] });
const line = makeCartLine({ variantId: variant.id, quantity: 2 });
const cart = makeCart({ lines: [line] });
```

---

## Helpers

Helpers live in `app/test/helpers/`.

### Mocks — `mock.js`

`fn`, `mockModule`, `importFresh`, `spyOn` and the env/global stubs are described under [Writing tests](#writing-tests).

`makePrismaMock(models)` returns a mock Prisma client. Pass an array of model name strings; each model gets auto-mocked methods: `findUnique`, `findFirst`, `findMany`, `create`, `update`, `upsert`, `delete`, `deleteMany`, `count`. The client also includes `$transaction`.

```js
import { fn, makePrismaMock, mockModule } from '#/test/helpers/mock.js';

const db = makePrismaMock(['cart', 'cartLine', 'product']);
await mockModule('#/libs/prisma.server.js', { default: db });

const { addLineToCart } = await import('#/core/cart/index.server.js');

it('adds a line to the cart', async () => {
  db.cart.findUnique.mockResolvedValue(makeCart());
  db.cartLine.create.mockResolvedValue(makeCartLine());

  await addLineToCart({ cartId: 'c1', variantId: 'v1' });

  expect(db.cartLine.create).toHaveBeenCalledTimes(1);
});
```

`makeLoggerMock()` returns a mock logger with `info`, `warn`, `error`, `debug` and `child` (which returns the logger), all `fn()`.

### Assertions — `expect.js`

Vitest-style partial matches for `remix/assert`: see [Writing tests](#writing-tests).

### Database URL helper — `db.js`

`getTestDatabaseUrl(workerId)` returns the database URL for a test worker. It checks `DATABASE_URL_TEST` first, then falls back to `/tmp/bermooda-test-${workerId}.db`. Used by integration tests that need a real SQLite file.

### Request helpers — `request.js`

Utilities for constructing test requests, useful when testing Remix loaders and actions directly.

---

## DB-per-Worker Pattern

Current tests mock Prisma at the module level, which is sufficient for unit and service tests. For integration tests that need real database queries, use the DB-per-worker pattern.

Each test process gets its own SQLite file, preventing test parallelism from causing data collisions.

**When to use:**

- Testing raw SQL or Prisma query behavior
- Testing database constraints and transactions end-to-end
- When mocking Prisma would obscure the logic under test

**How it works:**

`getTestDatabaseUrl(workerId)` returns a unique DB path per worker. Set `DATABASE_URL_TEST` to use a shared path, or omit it to use the automatic `/tmp/bermooda-test-${workerId}.db` fallback.

**Running with a single worker** (required until migration isolation is added):

```sh
DATABASE_URL_TEST=file:/tmp/bermooda-test-0.db npm run test -- --test-concurrency=1 app/core/<area>
```

Integration test files should create and tear down their own data rather than relying on a pre-seeded database.

---

## Coverage

`npm run test:coverage` runs the tests with `--experimental-test-coverage`, scoped to `app/core` without its tests. Node reports the files some test loads; a file no test imports is not listed. Modules replaced with `mockModule` count only where they ran for real: `scripts/test.mjs` excludes everything outside `app/core` rather than including `app/core`, because Node checks include globs before it skips mocked modules.

### Thresholds

| Metric    | Threshold |
| --------- | --------- |
| Lines     | 80%       |
| Branches  | 80%       |
| Functions | 80%       |

Dropping below any threshold makes `npm run test:coverage` exit with a non-zero code. (Node has no statements metric.)

### Checking coverage locally

```sh
npm run test:coverage
```

The report is printed to the terminal, with the uncovered lines of each file.

---

## Coverage Targets

The following 17 areas are the required coverage targets from the project specification. Each corresponds to one or more test files under `app/core/`.

1. **Totals engine** — subtotal, discount, shipping, and tax calculations; exact cart-currency price lookup; browsing fallback pricing; tax modes (inclusive/exclusive)

2. **Cart service** — add/remove/update line operations; currency lock behavior; snapshot pricing at add-to-cart time; cart expiry; guest-to-customer merge on login

3. **Checkout pipeline** — step transitions and validation; server-side price recompute before order creation; idempotent order creation (no duplicate orders on retry); inventory decrement on confirm

4. **Order service** — create from completed checkout; status transition rules; refund flow; fulfillment tracking

5. **Plugin loader** — manifest validation on load; hook registration and deregistration; dispatch order across plugins; error isolation (one failing hook does not abort others); `ctx.plugin.*` namespacing; enable/disable lifecycle hooks

6. **Theme resolver** — active theme resolution; manifest validation; component mapping from theme to filesystem; fallback to default theme; fail-fast on missing required component

7. **Provider registry** — register and lookup providers by type; `defineProvider` input validation

8. **i18n resolver** — locale resolution chain (request > user preference > shop default > fallback); missing-key behavior; merging plugin and theme translation catalogs

9. **Translation service** — read translations with locale fallback; write translations per locale; slug uniqueness enforcement

10. **Currency service** — active currency resolution; exact `VariantPrice` lookup for checkout; browsing price fallback; `Intl.NumberFormat` output formatting

11. **Stripe payment adapter** — `startPayment` return shape; webhook signature verification (Stripe SDK mocked); idempotent event replay; refund initiation flow

12. **Webhook idempotency** — `WebhookEvent` deduplication: replayed events with a known `eventId` are skipped without side effects

13. **Discount engine** — percent-off and fixed-amount discount types; minimum subtotal enforcement; expiry date checks; max-uses enforcement

14. **Inventory** — atomic stock decrement; race condition handling when stock reaches zero concurrently; skip decrement when `inventoryTracked` is false

15. **Auth boundaries** — admin route middleware redirects unauthenticated users; customer route middleware redirects correctly; session isolation between roles; dual auth API base paths; guest cart token rotation on login

16. **Sample plugin integration** — end-to-end test that the sample plugin's `order.created` hook fires and produces the expected side effect when dispatched through the plugin loader

17. **Default theme smoke test** — all required theme components render without error when given mock loader data; no missing-component errors on a clean render pass

---

## CI

The CI workflow (`.github/workflows/ci.yml`) runs three jobs on every pull request: `lint`, `build`, and `test`. The `test` job runs `npm run test`; coverage and its thresholds are checked locally with `npm run test:coverage`.
