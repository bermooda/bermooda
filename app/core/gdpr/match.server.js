// app/core/gdpr/match.server.js
// Finding the rows and stored payloads that are about one person.

import { and, eq, isNull, or, sql } from 'drizzle-orm';

/**
 * Whether an email column holds `email` (already normalized), in any case.
 *
 * @param {import('drizzle-orm').Column} column
 * @param {string} email
 */
export function emailIs(column, email) {
  return sql`lower(${column}) = ${email}`;
}

/**
 * Rows of the customer, plus rows without a customer that carry their email:
 * guest orders and checkouts. A row of another customer never matches.
 *
 * @param {{ customerId: import('drizzle-orm').Column, email: import('drizzle-orm').Column }} table
 * @param {{ customerId: string, email: string | null }} person - `email: null` leaves guest rows out
 */
export function ownedByOrGuest(table, { customerId, email }) {
  return or(
    eq(table.customerId, customerId),
    email
      ? and(isNull(table.customerId), emailIs(table.email, email))
      : undefined
  );
}

/**
 * A test for text that contains `email` as a whole address:
 * `ann@example.com` is not in `joann@example.com`.
 *
 * @param {string} email
 * @returns {RegExp}
 */
export function emailPattern(email) {
  const escaped = email.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(
    `(?<![a-z0-9._%+-])${escaped}(?![a-z0-9-]|\\.[a-z0-9])`,
    'gi'
  );
}
