// app/core/reporting/shared.server.js
// Shared constants and query helpers for reporting.

import { and, between, inArray } from 'drizzle-orm';

import { DEFAULT_LOCALE } from '#/core/i18n/locales.js';
import { DEFAULT_CURRENCY } from '#/core/settings/defaults.js';
import { get, isValidCurrencyCode } from '#/core/settings/index.server.js';
import { SETTING_KEYS } from '#/core/settings/keys.js';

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

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Parse a date-range filter. Days are whole UTC days, both included. Without
 * a start date the range begins 30 days before its end.
 *
 * @param {{ startDate?: string, endDate?: string }} params
 * @returns {{ start: Date, end: Date }}
 */
export function parseDateRange({ startDate, endDate } = {}) {
  const end = endDate ? new Date(`${endDate}T23:59:59.999Z`) : new Date();
  const start = startDate
    ? new Date(`${startDate}T00:00:00.000Z`)
    : new Date((Math.floor(end.getTime() / DAY_MS) - 30) * DAY_MS);
  return { start, end };
}

/**
 * The currency of a report's amounts: the one asked for, or the shop's
 * default. Amounts in other currencies are left out, never added up.
 *
 * @param {{ currency?: string }} [params]
 * @returns {Promise<string>}
 */
export async function resolveReportCurrency({ currency } = {}) {
  return (
    currency?.trim().toUpperCase() ||
    (await get(SETTING_KEYS.DEFAULT_CURRENCY)) ||
    DEFAULT_CURRENCY
  );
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
 * Relational-query where clause for paid orders in a date range, in one
 * currency if `currency` is given.
 *
 * @param {{ startDate?: string, endDate?: string, currency?: string }} params
 */
export function buildPaidOrderWhere(params = {}) {
  const range = parseDateRange(params);
  return {
    createdAt: buildCreatedAtFilter(range),
    status: { in: PAID_ORDER_STATUSES },
    ...(params.currency ? { currency: params.currency } : {}),
  };
}

/**
 * Relational-query where clause for order lines on paid orders in a date range.
 *
 * @param {{ startDate?: string, endDate?: string, currency?: string }} params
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
 * @returns {{ startDate?: string, endDate?: string, currency?: string, locale: string, limit: number }}
 */
export function parseReportParams(source = {}) {
  const read = (key) => {
    if (source instanceof URLSearchParams) {
      const value = source.get(key);
      return value === null || value === '' ? undefined : value;
    }
    const value = source[key];
    if (value === null || value === undefined || value === '') return undefined;
    return value.toString();
  };

  const startDate = read('startDate')?.trim();
  const endDate = read('endDate')?.trim();
  const currency = read('currency')?.trim().toUpperCase();
  const locale = read('locale')?.trim() || DEFAULT_LOCALE;
  const limit = Math.min(
    Math.max(
      1,
      parseInt(read('limit') ?? String(DEFAULT_REPORT_LIMIT), 10) ||
        DEFAULT_REPORT_LIMIT
    ),
    MAX_REPORT_LIMIT
  );

  return {
    ...(startDate ? { startDate } : {}),
    ...(endDate ? { endDate } : {}),
    ...(isValidCurrencyCode(currency) ? { currency } : {}),
    locale,
    limit,
  };
}
