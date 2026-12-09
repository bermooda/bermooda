// app/test/helpers/expect.js
// Partial matches for `remix/assert`, whose `expect` knows only a top-level
// `expect.objectContaining`: `match.*` values work at any depth inside the
// expected value of the assertions below.

import { AssertionError } from 'remix/assert';

const MATCHER = Symbol('match');

/**
 * @typedef {{ [MATCHER]: true, name: string, test: (value: unknown) => boolean }} Matcher
 */

/**
 * @param {string} name
 * @param {(value: unknown) => boolean} test
 * @returns {Matcher}
 */
function matcher(name, test) {
  return { [MATCHER]: true, name, test };
}

/** @param {unknown} value */
function isMatcher(value) {
  return typeof value === 'object' && value !== null && MATCHER in value;
}

/** Values that stand for "any value of this kind" inside an expected value. */
export const match = {
  /** @param {Function} type a constructor, or `String`, `Number`, `Boolean`, `Function`, `Object` */
  any: (type) =>
    matcher(`any(${type.name})`, (value) => {
      if (value === null || value === undefined) return false;
      if (type === String)
        return typeof value === 'string' || value instanceof String;
      if (type === Number)
        return typeof value === 'number' || value instanceof Number;
      if (type === Boolean)
        return typeof value === 'boolean' || value instanceof Boolean;
      if (type === Function) return typeof value === 'function';
      if (type === Object) return typeof value === 'object';
      return value instanceof type;
    }),
  /** Anything but `null` and `undefined`. */
  anything: () =>
    matcher('anything', (value) => value !== null && value !== undefined),
  /** @param {Record<string, unknown>} expected keys the value must have (others may exist) */
  objectContaining: (expected) =>
    matcher(`objectContaining(${describe(expected)})`, (value) =>
      containsObject(value, expected)
    ),
  /** @param {unknown[]} expected items the array must contain, in any order */
  arrayContaining: (expected) =>
    matcher(
      `arrayContaining(${describe(expected)})`,
      (value) =>
        Array.isArray(value) &&
        expected.every((item) =>
          value.some((candidate) => equals(candidate, item))
        )
    ),
  /** @param {RegExp | string} pattern */
  stringMatching: (pattern) =>
    matcher(
      `stringMatching(${pattern})`,
      (value) =>
        typeof value === 'string' &&
        (typeof pattern === 'string'
          ? value.includes(pattern)
          : pattern.test(value))
    ),
  /** @param {string} part */
  stringContaining: (part) =>
    matcher(
      `stringContaining(${JSON.stringify(part)})`,
      (value) => typeof value === 'string' && value.includes(part)
    ),
};

/**
 * @param {unknown} value
 * @param {Record<string, unknown>} expected
 */
function containsObject(value, expected) {
  if (typeof value !== 'object' || value === null) return false;
  return Object.keys(expected).every(
    (key) =>
      (key in value || expected[key] === undefined) &&
      equals(/** @type {any} */ (value)[key], expected[key])
  );
}

/**
 * Deep equality like Vitest's `toEqual`: `match.*` values match by their
 * test, `undefined` properties count as missing, and prototypes are not
 * compared.
 *
 * @param {unknown} actual
 * @param {unknown} expected
 * @returns {boolean}
 */
export function equals(actual, expected) {
  if (isMatcher(expected))
    return /** @type {Matcher} */ (expected).test(actual);
  if (Object.is(actual, expected)) return true;
  if (typeof actual !== 'object' || typeof expected !== 'object') return false;
  if (actual === null || expected === null) return false;
  if (actual instanceof Date || expected instanceof Date) {
    return (
      actual instanceof Date &&
      expected instanceof Date &&
      actual.getTime() === expected.getTime()
    );
  }
  if (actual instanceof RegExp || expected instanceof RegExp) {
    return String(actual) === String(expected);
  }
  if (Array.isArray(actual) !== Array.isArray(expected)) return false;
  if (Array.isArray(actual)) {
    const list = /** @type {unknown[]} */ (expected);
    return (
      actual.length === list.length &&
      actual.every((item, index) => equals(item, list[index]))
    );
  }
  if (actual instanceof Map || actual instanceof Set) {
    return equals([...actual], [.../** @type {any} */ (expected)]);
  }
  if (actual instanceof Error && expected instanceof Error) {
    return actual.message === expected.message && actual.name === expected.name;
  }
  const keys = (/** @type {object} */ value) =>
    Object.keys(value).filter(
      (key) => /** @type {any} */ (value)[key] !== undefined
    );
  const actualKeys = keys(actual);
  const expectedKeys = keys(expected);
  return (
    actualKeys.length === expectedKeys.length &&
    expectedKeys.every(
      (key) =>
        Object.prototype.hasOwnProperty.call(actual, key) &&
        equals(
          /** @type {any} */ (actual)[key],
          /** @type {any} */ (expected)[key]
        )
    )
  );
}

/**
 * Like `toMatchObject`: every key of `expected` matches, recursively; arrays
 * match item by item.
 *
 * @param {unknown} actual
 * @param {unknown} expected
 * @returns {boolean}
 */
function matchesObject(actual, expected) {
  if (isMatcher(expected))
    return /** @type {Matcher} */ (expected).test(actual);
  if (Array.isArray(expected)) {
    return (
      Array.isArray(actual) &&
      actual.length === expected.length &&
      expected.every((item, index) => matchesObject(actual[index], item))
    );
  }
  if (
    typeof expected === 'object' &&
    expected !== null &&
    Object.getPrototypeOf(expected) === Object.prototype
  ) {
    if (typeof actual !== 'object' || actual === null) return false;
    return Object.keys(expected).every(
      (key) =>
        key in actual &&
        matchesObject(
          /** @type {any} */ (actual)[key],
          /** @type {any} */ (expected)[key]
        )
    );
  }
  return equals(actual, expected);
}

/** @param {unknown} value */
function describe(value) {
  return JSON.stringify(value, (_key, item) =>
    isMatcher(item)
      ? `<${item.name}>`
      : typeof item === 'function'
        ? `[Function ${item.name}]`
        : item instanceof Error
          ? `${item.name}: ${item.message}`
          : item
  );
}

/**
 * @param {boolean} pass
 * @param {string} message
 * @param {string} operator
 */
function check(pass, message, operator) {
  if (!pass) throw new AssertionError({ message, operator });
}

/**
 * @param {any} spy a `node:test` mock function
 * @returns {unknown[][]}
 */
function callsOf(spy) {
  if (typeof spy !== 'function' || !Array.isArray(spy.mock?.calls)) {
    throw new TypeError('expected a mock function');
  }
  return spy.mock.calls.map((/** @type {any} */ call) => call.arguments);
}

/**
 * Some call of `spy` had arguments equal to `args` (`match.*` allowed).
 *
 * @param {any} spy
 * @param {...unknown} args
 */
export function expectCalledWith(spy, ...args) {
  const calls = callsOf(spy);
  check(
    calls.some((call) => equals(call, args)),
    `expected a call with ${describe(args)}, got ${describe(calls)}`,
    'calledWith'
  );
}

/**
 * No call of `spy` had arguments equal to `args`.
 *
 * @param {any} spy
 * @param {...unknown} args
 */
export function expectNotCalledWith(spy, ...args) {
  const calls = callsOf(spy);
  check(
    !calls.some((call) => equals(call, args)),
    `expected no call with ${describe(args)}, got ${describe(calls)}`,
    'notCalledWith'
  );
}

/**
 * Call number `nth` (from 1) of `spy` had arguments equal to `args`.
 *
 * @param {any} spy
 * @param {number} nth
 * @param {...unknown} args
 */
export function expectNthCalledWith(spy, nth, ...args) {
  const calls = callsOf(spy);
  check(
    nth >= 1 && nth <= calls.length && equals(calls[nth - 1], args),
    `expected call ${nth} with ${describe(args)}, got ${describe(calls[nth - 1])}`,
    'nthCalledWith'
  );
}

/**
 * The last call of `spy` had arguments equal to `args`.
 *
 * @param {any} spy
 * @param {...unknown} args
 */
export function expectLastCalledWith(spy, ...args) {
  const calls = callsOf(spy);
  check(
    calls.length > 0 && equals(calls[calls.length - 1], args),
    `expected the last call with ${describe(args)}, got ${describe(calls.at(-1))}`,
    'lastCalledWith'
  );
}

/**
 * `actual` equals `expected` (`match.*` allowed, `undefined` properties
 * ignored, prototypes not compared).
 *
 * @param {unknown} actual
 * @param {unknown} expected
 */
export function expectEqual(actual, expected) {
  check(
    equals(actual, expected),
    `expected ${describe(actual)} to equal ${describe(expected)}`,
    'equal'
  );
}

/**
 * `actual` has at least the keys of `expected`, recursively (`match.*`
 * allowed).
 *
 * @param {unknown} actual
 * @param {unknown} expected
 */
export function expectMatchObject(actual, expected) {
  check(
    matchesObject(actual, expected),
    `expected ${describe(actual)} to match ${describe(expected)}`,
    'matchObject'
  );
}

/**
 * A predicate for `toThrow()` and `rejects.toThrow()` of `remix/assert`,
 * which call a function argument with the error:
 * `expect(fn).toThrow(matching(match.objectContaining({ code: 'X' })))`.
 *
 * @param {unknown} expected
 * @returns {(value: unknown) => boolean}
 */
export function matching(expected) {
  return (value) => equals(value, expected);
}
