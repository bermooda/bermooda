// app/core/reporting/shared.server.js
// Shared constants and query helpers for reporting.

import { and, between, inArray } from 'drizzle-orm';

import { DEFAULT_LOCALE } from '#/core/i18n/locales.js';

/**
 * Orders that were paid: `confirmed` by the payment provider, or marked `paid`
 * by staff. Refunds are reported separately, so refunded orders stay in.
 */
export const PAID_ORDER_STATUSES = [
  'confirmed',
  'paid',
  'fulfilled',
  'refunded',
];

export const DEFAULT_REPORT_LIMIT = 20;
export const MAX_REPORT_LIMIT = 100;

/**
 * Parse a date-range filter with sensible defaults (last 30 days).
 *
 * @param {{ startDate?: string, endDate?: string }} params
 * @returns {{ start: Date, end: Date }}
 */
export function parseDateRange({ startDate, endDate } = {}) {
  const end = endDate ? new Date(`${endDate}T23:59:59.999Z`) : new Date();
  const start = startDate
    ? new Date(`${startDate}T00:00:00.000Z`)
    : new Date(end.getTime() - 30 * 24 * 60 * 60 * 1000);
  return { start, end };
}

/**
 * Build a relational-query `createdAt` filter for the given range.
 *
 * @param {{ start: Date, end: Date }} range
 */
export function buildCreatedAtFilter(range) {
  return { gte: range.start, lte: range.end };
}

/**
 * Relational-query where clause for paid orders in a date range.
 *
 * @param {{ startDate?: string, endDate?: string }} params
 */
export function buildPaidOrderWhere(params = {}) {
  const range = parseDateRange(params);
  return {
    createdAt: buildCreatedAtFilter(range),
    status: { in: PAID_ORDER_STATUSES },
  };
}

/**
 * Relational-query where clause for order lines on paid orders in a date range.
 *
 * @param {{ startDate?: string, endDate?: string }} params
 */
export function buildPaidOrderLineWhere(params = {}) {
  return { order: buildPaidOrderWhere(params) };
}

/**
 * SQL condition: `column` falls within the range (inclusive).
 *
 * @param {import('drizzle-orm').Column} column
 * @param {{ start: Date, end: Date }} range
 */
export function inRange(column, range) {
  return between(column, range.start, range.end);
}

/**
 * SQL condition for paid orders created within the range.
 *
 * @param {{ createdAt: import('drizzle-orm').Column, status: import('drizzle-orm').Column }} order
 *   the Order table
 * @param {{ start: Date, end: Date }} range
 */
export function paidOrderCondition(order, range) {
  return and(
    inRange(order.createdAt, range),
    inArray(order.status, PAID_ORDER_STATUSES)
  );
}

/**
 * Parse report query params from URLSearchParams or a plain object.
 *
 * @param {URLSearchParams|Record<string, string|undefined|null>} [source]
 * @returns {{ startDate?: string, endDate?: string, locale: string, limit: number }}
 */
export function parseReportParams(source = {}) {
  const get = (key) => {
    if (source instanceof URLSearchParams) {
      const value = source.get(key);
      return value === null || value === '' ? undefined : value;
    }
    const value = source[key];
    if (value === null || value === undefined || value === '') return undefined;
    return value.toString();
  };

  const startDate = get('startDate')?.trim();
  const endDate = get('endDate')?.trim();
  const locale = get('locale')?.trim() || DEFAULT_LOCALE;
  const limit = Math.min(
    Math.max(
      1,
      parseInt(get('limit') ?? String(DEFAULT_REPORT_LIMIT), 10) ||
        DEFAULT_REPORT_LIMIT
    ),
    MAX_REPORT_LIMIT
  );

  return {
    ...(startDate ? { startDate } : {}),
    ...(endDate ? { endDate } : {}),
    locale,
    limit,
  };
}
