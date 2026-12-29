import { describe, it } from 'node:test';

import { expect } from 'remix/assert';

import {
  parseCatalogSearchParams,
  parseStorefrontSearchParams,
} from '#/core/catalog/filter-params.js';

const parse = (query) =>
  parseCatalogSearchParams(new URL(`http://localhost/search?${query}`));

describe('parseCatalogSearchParams', () => {
  it('reads sort, page and filters', () => {
    expect(
      parse(
        'sort=price_asc&page=3&priceMin=1000&priceMax=5000&inStock=1&attr_Color=Red,Blue'
      )
    ).toEqual({
      sort: 'price_asc',
      page: 3,
      filters: {
        priceMin: 1000,
        priceMax: 5000,
        inStock: true,
        attributes: { Color: ['Red', 'Blue'] },
      },
    });
  });

  for (const [value, page] of [
    ['', 1],
    ['abc', 1],
    ['-2', 1],
    ['1.5', 1],
    ['Infinity', 1],
    ['9'.repeat(30), Number.MAX_SAFE_INTEGER],
  ]) {
    it(`reads page=${value} as ${page}`, () => {
      expect(parse(`page=${value}`).page).toBe(page);
    });
  }

  for (const [value, cents] of [
    ['', undefined],
    ['abc', undefined],
    ['Infinity', undefined],
    ['0', 0],
    ['1050.4', 1050],
    ['1e12', 2147483647],
    ['-1e12', -2147483647],
  ]) {
    it(`reads priceMin=${value} as ${cents}`, () => {
      expect(parse(`priceMin=${value}`).filters.priceMin).toBe(cents);
    });
  }
});

describe('parseStorefrontSearchParams', () => {
  it('adds the query and category', () => {
    const { query, page, filters } = parseStorefrontSearchParams(
      new URL('http://localhost/search?q=hat&category=c1')
    );

    expect({ query, page, categoryId: filters.categoryId }).toEqual({
      query: 'hat',
      page: 1,
      categoryId: 'c1',
    });
  });
});
