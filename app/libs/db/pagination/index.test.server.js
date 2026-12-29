import { describe, it } from 'node:test';

import { expect } from 'remix/assert';

import {
  buildPaginationMeta,
  buildPagination,
  MAX_PAGE,
  normalizePagination,
  parseListPagination,
  readQueryParam,
} from '#/libs/db/pagination/index.server.js';

describe('pagination', () => {
  it('reads params from URLSearchParams', () => {
    const params = new URLSearchParams('page=2&limit=25');
    expect(readQueryParam(params, 'page')).toBe('2');
    expect(readQueryParam(params, 'missing')).toBeUndefined();
  });

  it('reads params from plain objects', () => {
    expect(readQueryParam({ page: '3', empty: '' }, 'page')).toBe('3');
    expect(readQueryParam({ empty: '' }, 'empty')).toBeUndefined();
  });

  it('parses list pagination with defaults and caps', () => {
    expect(parseListPagination({}, { limit: 20, max: 100 })).toEqual({
      page: 1,
      limit: 20,
    });

    expect(
      parseListPagination(new URLSearchParams('page=0&limit=500'), {
        limit: 20,
        max: 100,
      })
    ).toEqual({ page: 1, limit: 100 });
  });

  it('keeps page numbers within what a database can skip to', () => {
    for (const page of ['99999999999999999999999', '1e99', 'abc', '-5', '']) {
      const { page: parsed } = parseListPagination({ page });
      expect(Number.isSafeInteger(parsed)).toBe(true);
      expect(parsed >= 1 && parsed <= MAX_PAGE).toBe(true);
    }
    expect(parseListPagination({ page: '99999999999999999999999' }).page).toBe(
      MAX_PAGE
    );
    expect(normalizePagination({ page: 1e30 }).page).toBe(MAX_PAGE);
    expect(normalizePagination({ page: NaN }).page).toBe(1);
  });

  it('normalizes page and limit values', () => {
    expect(
      normalizePagination({
        page: 0,
        limit: 0,
        defaultLimit: 50,
        maxLimit: 100,
      })
    ).toEqual({ page: 1, limit: 50 });
    expect(
      normalizePagination({
        page: 2,
        limit: 250,
        defaultLimit: 50,
        maxLimit: 100,
      })
    ).toEqual({ page: 2, limit: 100 });
  });

  it('builds offset/limit values', () => {
    expect(
      buildPagination({
        page: 3,
        limit: 10,
        defaultLimit: 20,
        maxLimit: 100,
      })
    ).toEqual({ page: 3, limit: 10, offset: 20 });
  });

  it('builds pagination metadata', () => {
    expect(buildPaginationMeta({ page: 2, limit: 10, total: 25 })).toEqual({
      page: 2,
      limit: 10,
      total: 25,
      totalPages: 3,
    });
  });
});
