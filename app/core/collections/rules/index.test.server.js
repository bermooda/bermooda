import { describe, it } from 'node:test';

import { expect } from 'remix/assert';

import {
  parseCollectionRules,
  parseCollectionRulesFromForm,
  parseCollectionRulesInput,
  productMatchesCollectionRules,
} from '#/core/collections/rules/index.server.js';

const baseProduct = {
  tags: [{ tag: { name: 'sale' } }, { tag: { name: 'featured' } }],
  categories: [{ categoryId: 'cat-1' }],
  variants: [
    {
      inventoryTracked: true,
      inventoryCount: 5,
      prices: [{ currency: 'USD', priceCents: 2500 }],
    },
  ],
};

describe('parseCollectionRulesInput', () => {
  it('normalizes structured rules payloads', () => {
    expect(
      parseCollectionRulesInput({
        match: 'any',
        conditions: [
          { type: 'price_min', value: '1500' },
          { type: 'in_stock', value: 'true' },
          { type: 'tag', value: '' },
        ],
      })
    ).toEqual({
      match: 'any',
      conditions: [
        { type: 'price_min', value: 1500 },
        { type: 'in_stock', value: true },
      ],
    });
  });
});

describe('parseCollectionRulesFromForm', () => {
  it('parses admin form rule fields', () => {
    const formData = new FormData();
    formData.set('rulesMatch', 'any');
    formData.set('ruleType[0]', 'tag');
    formData.set('ruleValue[0]', 'sale');
    formData.set('ruleType[1]', 'price_max');
    formData.set('ruleValue[1]', '5000');

    expect(parseCollectionRulesFromForm(formData)).toEqual({
      match: 'any',
      conditions: [
        { type: 'tag', value: 'sale' },
        { type: 'price_max', value: 5000 },
      ],
    });
  });
});

describe('parseCollectionRules', () => {
  it('returns defaults for invalid JSON', () => {
    expect(parseCollectionRules('not-json')).toEqual({
      match: 'all',
      conditions: [],
    });
  });

  it('normalizes match mode and conditions', () => {
    expect(
      parseCollectionRules({
        match: 'any',
        conditions: [{ type: 'tag', value: 'sale' }],
      })
    ).toEqual({
      match: 'any',
      conditions: [{ type: 'tag', value: 'sale' }],
    });
  });
});

describe('productMatchesCollectionRules', () => {
  it('matches tag rules', () => {
    const rules = {
      match: 'all',
      conditions: [{ type: 'tag', value: 'sale' }],
    };
    expect(productMatchesCollectionRules(baseProduct, rules)).toBe(true);
    expect(
      productMatchesCollectionRules(baseProduct, {
        match: 'all',
        conditions: [{ type: 'tag', value: 'clearance' }],
      })
    ).toBe(false);
  });

  it('matches category rules', () => {
    expect(
      productMatchesCollectionRules(baseProduct, {
        match: 'all',
        conditions: [{ type: 'category', value: 'cat-1' }],
      })
    ).toBe(true);
  });

  it('matches price rules using the lowest variant price', () => {
    expect(
      productMatchesCollectionRules(baseProduct, {
        match: 'all',
        conditions: [
          { type: 'price_min', value: 2000 },
          { type: 'price_max', value: 3000 },
        ],
      })
    ).toBe(true);

    expect(
      productMatchesCollectionRules(baseProduct, {
        match: 'all',
        conditions: [{ type: 'price_max', value: 1000 }],
      })
    ).toBe(false);
  });

  it('matches in-stock rules', () => {
    expect(
      productMatchesCollectionRules(baseProduct, {
        match: 'all',
        conditions: [{ type: 'in_stock', value: true }],
      })
    ).toBe(true);

    const outOfStock = {
      ...baseProduct,
      variants: [{ inventoryTracked: true, inventoryCount: 0, prices: [] }],
    };
    expect(
      productMatchesCollectionRules(outOfStock, {
        match: 'all',
        conditions: [{ type: 'in_stock', value: true }],
      })
    ).toBe(false);
  });

  it('supports any-match mode', () => {
    expect(
      productMatchesCollectionRules(baseProduct, {
        match: 'any',
        conditions: [
          { type: 'tag', value: 'missing' },
          { type: 'tag', value: 'sale' },
        ],
      })
    ).toBe(true);
  });
});

describe('collection rules edge cases', () => {
  it('parseCollectionRulesInput returns defaults without rules and normalizes values', () => {
    expect(parseCollectionRulesInput(null)).toEqual({
      match: 'all',
      conditions: [],
    });
    expect(parseCollectionRulesInput('x')).toEqual({
      match: 'all',
      conditions: [],
    });
    expect(parseCollectionRulesInput({ match: 'any' })).toEqual({
      match: 'any',
      conditions: [],
    });
    expect(
      parseCollectionRulesInput({
        conditions: [
          { type: 'in_stock', value: 1 },
          { type: 'in_stock', value: '1' },
          { type: 'in_stock', value: 'no' },
          { type: 'tag', value: 5 },
          { type: 'tag', value: '' },
          { value: 'x' },
          null,
        ],
      }).conditions
    ).toEqual([
      { type: 'in_stock', value: true },
      { type: 'in_stock', value: true },
      { type: 'in_stock', value: false },
      { type: 'tag', value: '5' },
    ]);
  });

  it('parseCollectionRules accepts objects and drops a non-array condition list', () => {
    expect(parseCollectionRules({ match: 'any', conditions: 'x' })).toEqual({
      match: 'any',
      conditions: [],
    });
    expect(parseCollectionRules('null')).toEqual({
      match: 'all',
      conditions: [],
    });
    expect(parseCollectionRules(undefined)).toEqual({
      match: 'all',
      conditions: [],
    });
  });

  it('matches tags by name, categories by relation and skips blanks', () => {
    const product = {
      tags: [{ name: 'sale' }, { tag: {} }],
      categories: [{ category: { id: 'c1' } }, {}],
    };
    const rule = (type, value) => ({ conditions: [{ type, value }] });

    expect(productMatchesCollectionRules(product, rule('tag', 'sale'))).toBe(
      true
    );
    expect(productMatchesCollectionRules(product, rule('tag', ' '))).toBe(
      false
    );
    expect(productMatchesCollectionRules({}, rule('tag', 'sale'))).toBe(false);
    expect(productMatchesCollectionRules(product, rule('category', 'c1'))).toBe(
      true
    );
    expect(productMatchesCollectionRules(product, rule('category', ' '))).toBe(
      false
    );
    expect(productMatchesCollectionRules({}, rule('category', 'c1'))).toBe(
      false
    );
    expect(productMatchesCollectionRules(product, rule('vendor', 'x'))).toBe(
      false
    );
    expect(productMatchesCollectionRules(product, { conditions: [null] })).toBe(
      false
    );
  });

  it('price rules filter by currency and fail without prices', () => {
    const product = {
      variants: [
        {
          prices: [
            { currency: 'USD', priceCents: 1000 },
            { currency: 'EUR', priceCents: 500 },
          ],
        },
        {},
      ],
    };
    const rule = (type, value) => ({ conditions: [{ type, value }] });

    expect(
      productMatchesCollectionRules(product, rule('price_max', 600), {
        currency: 'USD',
      })
    ).toBe(false);
    expect(productMatchesCollectionRules(product, rule('price_max', 600))).toBe(
      true
    );
    expect(productMatchesCollectionRules({}, rule('price_min', 0))).toBe(false);
    expect(productMatchesCollectionRules({}, rule('price_max', 0))).toBe(false);
  });

  it('in-stock rules accept 1 and "1" and treat untracked variants as in stock', () => {
    const untracked = { variants: [{ inventoryTracked: false }] };
    const soldOut = {
      variants: [{ inventoryTracked: true, inventoryCount: 0 }],
    };
    const rule = (value) => ({ conditions: [{ type: 'in_stock', value }] });

    expect(productMatchesCollectionRules(untracked, rule(1))).toBe(true);
    expect(productMatchesCollectionRules(untracked, rule('1'))).toBe(true);
    expect(productMatchesCollectionRules(soldOut, rule(true))).toBe(false);
    expect(productMatchesCollectionRules({}, rule('false'))).toBe(true);
  });
});
