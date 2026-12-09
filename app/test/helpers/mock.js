// app/test/helpers/mock.js
// Mock functions and module mocks for tests on `node:test`.
//
// Importing this module registers a root `afterEach` that clears the call
// history of every `fn()` mock, so calls never bleed between tests.

import { existsSync, readFileSync } from 'node:fs';
import { createRequire, isBuiltin } from 'node:module';
import { dirname, join } from 'node:path';
import { afterEach, mock } from 'node:test';
import { fileURLToPath } from 'node:url';

import { parseSync } from 'oxc-parser';

/** @type {Set<MockFn>} */
const created = new Set();

/**
 * @typedef {((...args: any[]) => any) & {
 *   mock: any,
 *   mockImplementation: (impl: (...args: any[]) => any) => MockFn,
 *   mockImplementationOnce: (impl: (...args: any[]) => any) => MockFn,
 *   mockReturnValue: (value: unknown) => MockFn,
 *   mockReturnValueOnce: (value: unknown) => MockFn,
 *   mockResolvedValue: (value: unknown) => MockFn,
 *   mockResolvedValueOnce: (value: unknown) => MockFn,
 *   mockRejectedValue: (error: unknown) => MockFn,
 *   mockRejectedValueOnce: (error: unknown) => MockFn,
 *   mockClear: () => MockFn,
 *   mockReset: () => MockFn,
 * }} MockFn
 */

/** Counts calls across every `fn()` mock, for `mock.invocationCallOrder`. */
let callSequence = 0;

/**
 * A `node:test` mock function (`mock.calls[i].arguments`, works with the
 * `toHaveBeenCalled*` matchers of `remix/assert`) with Vitest's shortcuts to
 * set what it returns. `*Once` implementations queue up for the next calls, in
 * order; `mock.invocationCallOrder` numbers its calls among all `fn()` calls.
 *
 * @param {(...args: any[]) => any} [implementation] - default: returns `undefined`
 * @returns {MockFn}
 */
export function fn(implementation = () => undefined) {
  let current = implementation;
  /** @type {Array<(...args: any[]) => any>} */
  let queue = [];
  /** @type {number[]} */
  const callOrder = [];

  const spy = /** @type {MockFn} */ (
    /** @type {unknown} */ (
      mock.fn(function (/** @type {any[]} */ ...args) {
        callSequence += 1;
        callOrder.push(callSequence);
        const impl = queue.shift() ?? current;
        return new.target
          ? Reflect.construct(impl, args, new.target)
          : impl.apply(this, args);
      })
    )
  );
  Object.defineProperty(spy.mock, 'invocationCallOrder', {
    get: () => callOrder,
  });

  /** @param {(...args: any[]) => any} impl */
  const always = (impl) => {
    current = impl;
    return spy;
  };
  /** @param {(...args: any[]) => any} impl */
  const once = (impl) => {
    queue.push(impl);
    return spy;
  };

  Object.assign(spy, {
    mockImplementation: always,
    mockImplementationOnce: once,
    mockReturnValue: (/** @type {unknown} */ value) => always(() => value),
    mockReturnValueOnce: (/** @type {unknown} */ value) => once(() => value),
    mockResolvedValue: (/** @type {unknown} */ value) =>
      always(async () => value),
    mockResolvedValueOnce: (/** @type {unknown} */ value) =>
      once(async () => value),
    mockRejectedValue: (/** @type {unknown} */ error) =>
      always(async () => {
        throw error;
      }),
    mockRejectedValueOnce: (/** @type {unknown} */ error) =>
      once(async () => {
        throw error;
      }),
    // Like Vitest: clearing keeps the implementations, queued ones included.
    mockClear: () => {
      spy.mock.resetCalls();
      callOrder.length = 0;
      return spy;
    },
    mockReset: () => {
      spy.mock.resetCalls();
      callOrder.length = 0;
      queue = [];
      return always(implementation);
    },
  });
  created.add(spy);
  return spy;
}

/** Clears the call history of every `fn()` mock (implementations stay). */
export function clearAllMocks() {
  for (const spy of created) {
    spy.mockClear();
  }
}

/** Clears every `fn()` mock and puts back the implementation it was made with. */
export function resetAllMocks() {
  for (const spy of created) {
    spy.mockReset();
  }
}

/** @type {Array<() => void>} */
const restores = [];

/**
 * Replaces `object[method]` with an `fn()` mock that calls the original until
 * a test changes it; `restoreAllMocks()` puts the original back.
 *
 * @param {Record<string, any>} object
 * @param {string} method
 * @returns {MockFn}
 */
export function spyOn(object, method) {
  const original = object[method];
  const spy = fn((...args) => original.apply(object, args));
  object[method] = spy;
  restores.push(() => {
    object[method] = original;
  });
  return spy;
}

/** Puts back every method `spyOn()` replaced. */
export function restoreAllMocks() {
  while (restores.length > 0) restores.pop()?.();
}

afterEach(() => {
  clearAllMocks();
});

/**
 * Replaces a module for every later import in this test file (Node's
 * `mock.module`, `--experimental-test-module-mocks`). Import the modules under
 * test afterwards, with `await import(…)`: static imports run first.
 *
 * A module of the app is replaced the way `vi.mock` with a factory did: it is
 * never evaluated, and its exports that `exports` leaves out are `undefined`
 * (ESM checks imported names when it links, so they are read from its source).
 * `{ actual: true }` keeps the real ones instead, like a factory that spreads
 * `importOriginal()`: the real module, and the modules it imports, load here,
 * so mock those first. A package or builtin keeps its real exports: it cannot
 * import a mock of the app.
 *
 * @param {string} specifier - `#/…` or a package name
 * @param {Record<string, unknown>} exports - named exports, `default` included
 * @param {{ actual?: boolean }} [options]
 */
export async function mockModule(specifier, exports, { actual = false } = {}) {
  if (isBuiltin(specifier)) {
    const real = await import(specifier);
    // A builtin's default export is the module object, which Node cannot
    // reuse in a mock: give it a copy with the overrides.
    const merged = { ...real, ...exports };
    if (!('default' in exports))
      merged.default = { ...real.default, ...exports };
    mock.module(specifier, { exports: merged });
    return;
  }
  const url = import.meta.resolve(specifier);
  if (isCommonJs(url)) {
    // Node mocks a CommonJS module as one `module.exports` object: `import`
    // sees it as `default` and its keys as the named exports. `require` reads
    // the real one: `import` would cache it, and the mock would then miss.
    const { default: defaultExport, ...named } = exports;
    mock.module(specifier, {
      exports: {
        ...require(specifier),
        ...named,
        .../** @type {object} */ (defaultExport),
      },
    });
    return;
  }
  /** @type {Record<string, unknown>} */
  let real = {};
  if (actual || isPackage(url)) real = await import(specifier);
  else for (const name of exportNames(url)) real[name] = undefined;
  mock.module(specifier, { exports: { ...real, ...exports } });
}

let freshImports = 0;

/**
 * Imports a new instance of a module: it is evaluated again, its own imports
 * are not (ESM has no `vi.resetModules()`). For modules that read
 * `process.env` or keep state at their top level.
 *
 * @param {string} specifier - `#/…`
 */
export function importFresh(specifier) {
  freshImports += 1;
  return import(`${specifier}?fresh=${freshImports}`);
}

const require = createRequire(import.meta.url);

/**
 * Whether a resolved module is CommonJS (`require` reads it: `import` would
 * cache it, and a later `mock.module` of it would no longer apply).
 *
 * @param {string} url
 */
function isCommonJs(url) {
  if (!url.startsWith('file:')) return false;
  const path = fileURLToPath(url);
  if (path.endsWith('.cjs')) return true;
  if (!path.endsWith('.js')) return false;
  for (let dir = dirname(path); dir !== dirname(dir); dir = dirname(dir)) {
    const pkg = join(dir, 'package.json');
    if (existsSync(pkg)) {
      return JSON.parse(readFileSync(pkg, 'utf8')).type !== 'module';
    }
  }
  return true;
}

/** @param {string} url */
function isPackage(url) {
  return !url.startsWith('file:') || url.includes('/node_modules/');
}

/**
 * The export names of an ES module, read from its source (and the sources it
 * re-exports with `export *`), without evaluating it.
 *
 * @param {string} url
 * @param {Set<string>} [seen]
 * @returns {Set<string>}
 */
function exportNames(url, seen = new Set()) {
  /** @type {Set<string>} */
  const names = new Set();
  if (seen.has(url)) return names;
  seen.add(url);
  const path = fileURLToPath(url);
  const { module } = parseSync(path, readFileSync(path, 'utf8'), {
    sourceType: 'module',
  });
  for (const { entries } of module.staticExports) {
    for (const { importName, exportName, moduleRequest } of entries) {
      if (exportName.kind === 'Name' && exportName.name) {
        names.add(exportName.name);
      } else if (exportName.kind === 'Default') {
        names.add('default');
      } else if (importName.kind === 'AllButDefault' && moduleRequest) {
        const from = moduleRequest.value.startsWith('.')
          ? new URL(moduleRequest.value, url).href
          : import.meta.resolve(moduleRequest.value);
        for (const name of exportNames(from, seen)) {
          if (name !== 'default') names.add(name);
        }
      }
    }
  }
  return names;
}

/** @type {Map<string, string | undefined>} values before the first stub */
const envBefore = new Map();

/**
 * Sets `process.env[name]` (`undefined` deletes it) until `unstubAllEnvs()`.
 *
 * @param {string} name
 * @param {string | undefined} value
 */
export function stubEnv(name, value) {
  if (!envBefore.has(name)) envBefore.set(name, process.env[name]);
  if (value === undefined) delete process.env[name];
  else process.env[name] = value;
}

/** Restores every variable `stubEnv()` changed. */
export function unstubAllEnvs() {
  for (const [name, value] of envBefore) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
  envBefore.clear();
}

/** @type {Map<string, PropertyDescriptor | undefined>} */
const globalsBefore = new Map();

/**
 * Sets `globalThis[name]` until `unstubAllGlobals()`.
 *
 * @param {string} name
 * @param {unknown} value
 */
export function stubGlobal(name, value) {
  if (!globalsBefore.has(name)) {
    globalsBefore.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
  }
  Object.defineProperty(globalThis, name, {
    value,
    configurable: true,
    writable: true,
    enumerable: true,
  });
}

/** Restores every global `stubGlobal()` changed. */
export function unstubAllGlobals() {
  for (const [name, descriptor] of globalsBefore) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else delete globalThis[/** @type {any} */ (name)];
  }
  globalsBefore.clear();
}

/**
 * A minimal Prisma client mock with the given models.
 * Usage: `const db = makePrismaMock(['product', 'variant']);`
 *
 * @param {string[]} [models]
 */
export function makePrismaMock(models = []) {
  /** @type {Record<string, any>} */
  const prisma = {
    $transaction: fn(async (ops) => {
      if (typeof ops === 'function') return ops(prisma);
      return Promise.all(ops);
    }),
  };
  for (const model of models) {
    prisma[model] = {
      findUnique: fn(),
      findFirst: fn(),
      findMany: fn(),
      create: fn(),
      update: fn(),
      upsert: fn(),
      delete: fn(),
      deleteMany: fn(),
      count: fn(),
    };
  }
  return prisma;
}

/** A logger mock: `info`, `error`, `warn`, `debug`, and `child` (returns itself). */
export function makeLoggerMock() {
  /** @type {Record<string, MockFn>} */
  const logger = {
    info: fn(),
    error: fn(),
    warn: fn(),
    debug: fn(),
    child: fn(() => logger),
  };
  return logger;
}
