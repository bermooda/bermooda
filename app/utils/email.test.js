import { describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { isValidEmail, normalizeEmail } from '#/utils/email.js';

describe('normalizeEmail', () => {
  for (const [input, expected] of [
    [' Shop@Example.COM ', 'shop@example.com'],
    [null, ''],
    [undefined, ''],
    [42, '42'],
  ]) {
    it(`normalizes ${JSON.stringify(input)} to ${JSON.stringify(expected)}`, () => {
      expect(normalizeEmail(input)).toBe(expected);
    });
  }
});

describe('isValidEmail', () => {
  for (const [input, expected] of [
    ['a@example.com', true],
    [' A@Example.com ', true],
    ['', false],
    ['a@example', false],
    ['a b@example.com', false],
    ['not-an-email', false],
    [null, false],
  ]) {
    it(`${JSON.stringify(input)} → ${JSON.stringify(expected)}`, () => {
      expect(isValidEmail(input)).toBe(expected);
    });
  }
});
