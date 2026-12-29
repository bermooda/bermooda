import { describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { createReferenceNumber } from '#/utils/reference-number.server.js';

describe('createReferenceNumber', () => {
  it('has the prefix, the time and a random suffix', () => {
    expect(createReferenceNumber('ORD')).toMatch(
      /^ORD-\d{13}-[2-9A-HJKMNP-Z]{4}$/
    );
  });

  it('differs within a millisecond', () => {
    const numbers = Array.from({ length: 20 }, () =>
      createReferenceNumber('ORD')
    );
    expect(new Set(numbers).size).toBe(20);
  });
});
