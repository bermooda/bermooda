# Testing

## Overview

Bermooda's tests run in Node. They are moving from [Vitest](https://vitest.dev/) to Node's test runner (`node:test`, see below); until that is done, `npm run test` runs both. The `.server` suffix marks tests of server-only modules; it no longer selects an environment.

The philosophy is to test behavior through mocks and factories rather than hitting real databases. Prisma is mocked at the module level in server tests, keeping them fast and deterministic. A DB-per-worker pattern is available for integration tests that require a real SQLite instance.

---

## Moving to `node:test` (Remix v3, Phase 7)

The tests are moving from Vitest to Node's test runner, a few directories per PR ([plan](superpowers/plans/2026-12-03-remix-v3-migration.md), Phase 7). A file that imports `node:test` runs with `npm run test:node` (`scripts/test-node.mjs`) and Vitest skips it; `npm run test` runs both. Write new and moved tests this way:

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
- `app/test/global-setup.js` gives each test file its own in-memory queue database.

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
app/routes/webhooks/$provider.test.js           # Route handler through fetchApp, Node via routes include
```

---

## Running Tests

| Command                 | Description                                           |
| ----------------------- | ----------------------------------------------------- |
| `npm run test`          | Run all tests once (Vitest, then `npm run test:node`) |
| `npm run test:watch`    | Watch mode — re-runs on file change                   |
| `npm run test:coverage` | Run all tests and emit coverage report                |

To run one runner: `npx vitest run` for the files still on Vitest, `npm run test:node` for the files on `node:test` (add `--test-update-snapshots` to update file snapshots).

---

## Test Setup

Vitest loads `app/test-setup.js` before each test file (`node:test` files: see above). The setup file:

- Gives each test file its own in-memory queue database (`QUEUE_DATABASE_PATH=:memory:`)
- Calls `vi.clearAllMocks()` after every test, so mock call history and return values never bleed between tests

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

### Prisma mock — `mocks.js`

`makePrismaMock(models)` returns a mock Prisma client. Pass an array of model name strings; each model gets auto-mocked methods: `findUnique`, `findFirst`, `findMany`, `create`, `update`, `upsert`, `delete`, `deleteMany`, `count`. The client also includes `$transaction`.

```js
import { makePrismaMock, makeLoggerMock } from '#test/helpers/mocks.js';
import { vi } from 'vitest';

const db = makePrismaMock(['cart', 'cartLine', 'product']);
const logger = makeLoggerMock();

vi.mock('#core/db.server.js', () => ({ db }));

test('adds a line to the cart', async () => {
  db.cart.findUnique.mockResolvedValue(makeCart());
  db.cartLine.create.mockResolvedValue(makeCartLine());

  const result = await addLineToCart(db, { cartId: 'c1', variantId: 'v1' });

  expect(db.cartLine.create).toHaveBeenCalledOnce();
  expect(result.lines).toHaveLength(1);
});
```

`makeLoggerMock()` returns a mock logger with `info`, `warn`, `error`, and `debug` methods, all `vi.fn()`.

### Database URL helper — `db.js`

`getTestDatabaseUrl(workerId)` returns the database URL for a test worker. It checks `DATABASE_URL_TEST` first, then falls back to `/tmp/bermooda-test-${workerId}.db`. Used by integration tests that need a real SQLite file.

### Request helpers — `request.js`

Utilities for constructing test requests, useful when testing Remix loaders and actions directly.

---

## DB-per-Worker Pattern

Current tests mock Prisma at the module level, which is sufficient for unit and service tests. For integration tests that need real database queries, use the DB-per-worker pattern.

Each Vitest worker gets its own SQLite file, preventing test parallelism from causing data collisions.

**When to use:**

- Testing raw SQL or Prisma query behavior
- Testing database constraints and transactions end-to-end
- When mocking Prisma would obscure the logic under test

**How it works:**

`getTestDatabaseUrl(workerId)` returns a unique DB path per worker. Set `DATABASE_URL_TEST` to use a shared path, or omit it to use the automatic `/tmp/bermooda-test-${workerId}.db` fallback.

**Running with a single worker** (required until migration isolation is added):

```sh
DATABASE_URL_TEST=file:/tmp/bermooda-test-0.db npx vitest --pool=forks --poolOptions.forks.singleFork
```

Integration test files should create and tear down their own data rather than relying on a pre-seeded database.

---

## Coverage

Coverage is collected with the v8 provider and scoped to `app/core/**`. All files in that directory are included in the report whether or not they have a test file.

### Thresholds

The following thresholds apply to `app/core/**` and are enforced in CI:

| Metric     | Threshold |
| ---------- | --------- |
| Statements | 80%       |
| Branches   | 80%       |
| Functions  | 80%       |
| Lines      | 80%       |

Dropping below any threshold causes `npm run test:coverage` to exit with a non-zero code and fails the CI build.

### Checking coverage locally

```sh
npm run test:coverage
```

The report is written to `coverage/` and printed to the terminal. Open `coverage/index.html` in a browser for line-by-line detail.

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

The CI workflow (`.github/workflows/ci.yml`) runs three jobs on every pull request: `lint`, `build`, and `test`. The `test` job runs `npm run test:coverage`, which enforces the `app/core/**` 80% thresholds. A coverage regression that drops any metric below the threshold blocks the PR.
