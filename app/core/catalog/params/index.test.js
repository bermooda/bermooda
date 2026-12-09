import { describe, it } from 'node:test';

import { expect } from 'remix/assert';

import {
  parsePublicCatalogDetailParams,
  parsePublicCatalogListParams,
  parsePublicCategoryListParams,
} from '#/core/catalog/params/index.js';

describe('parsePublicCatalogListParams', () => {
  it('applies defaults and caps limit', () => {
    const url = new URL('http://localhost/api/v1/catalog');
    expect(parsePublicCatalogListParams(url)).toEqual({
      page: 1,
      limit: 20,
      locale: 'en',
      currency: 'USD',
      categoryId: undefined,
    });
  });

  it('parses pagination, locale, currency, and categoryId', () => {
    const url = new URL(
      'http://localhost/api/v1/catalog?page=2&limit=500&locale=de&currency=EUR&categoryId=cat_1'
    );
    expect(parsePublicCatalogListParams(url)).toEqual({
      page: 2,
      limit: 100,
      locale: 'de',
      currency: 'EUR',
      categoryId: 'cat_1',
    });
  });

  for (const [query, expected] of [
    ['page=abc&limit=-1', { page: 1, limit: 1 }],
    ['page=0&limit=abc', { page: 1, limit: 20 }],
    ['page=-3&limit=0', { page: 1, limit: 20 }],
  ]) {
    it(`falls back or clamps for ${query}`, () => {
      const url = new URL(`http://localhost/api/v1/catalog?${query}`);
      expect(parsePublicCatalogListParams(url)).toMatchObject(expected);
    });
  }
});

describe('parsePublicCatalogDetailParams', () => {
  it('parses locale and currency', () => {
    const url = new URL(
      'http://localhost/api/v1/catalog/prod_1?locale=fr&currency=CAD'
    );
    expect(parsePublicCatalogDetailParams(url)).toEqual({
      locale: 'fr',
      currency: 'CAD',
    });
  });
});

describe('parsePublicCategoryListParams', () => {
  it('parses locale with default', () => {
    const url = new URL('http://localhost/api/v1/categories?locale=es');
    expect(parsePublicCategoryListParams(url)).toEqual({ locale: 'es' });
  });
});
