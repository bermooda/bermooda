// Numbers people see for orders and quotes.

import { randomInt } from 'node:crypto';

// No 0/O, 1/I/L: people read these out and type them in.
const ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
const SUFFIX_LENGTH = 4;

/**
 * A new reference number, such as `ORD-1766912345678-K7QX`: the time in
 * milliseconds (so numbers sort by age), and a random suffix, because two
 * orders can be placed in the same millisecond.
 *
 * @param {string} prefix
 * @returns {string}
 */
export function createReferenceNumber(prefix) {
  let suffix = '';
  for (let i = 0; i < SUFFIX_LENGTH; i++) {
    suffix += ALPHABET[randomInt(ALPHABET.length)];
  }
  return `${prefix}-${Date.now()}-${suffix}`;
}
