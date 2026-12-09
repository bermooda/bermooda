import { describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { diffContract, firstObjectArray, shapeOf } from './http-contract.mjs';

describe('shapeOf', () => {
  it('keeps sorted keys and value types, not values', () => {
    expect(shapeOf({ b: 1, a: 'x', c: null, d: true })).toEqual({
      a: 'string',
      b: 'number',
      c: 'null',
      d: 'boolean',
    });
  });

  it('describes arrays by their first element', () => {
    expect(
      shapeOf({ items: [{ id: 'a' }, { id: 'b', extra: 1 }], none: [] })
    ).toEqual({
      items: [{ id: 'string' }],
      none: [],
    });
  });
});

describe('firstObjectArray', () => {
  it('finds the first array of objects breadth first', () => {
    const json = {
      meta: { total: 2 },
      products: [{ id: 'p1' }],
      nested: { orders: [{ id: 'o1' }] },
    };
    expect(firstObjectArray(json)).toEqual([{ id: 'p1' }]);
  });

  it('ignores arrays of scalars and empty arrays', () => {
    expect(firstObjectArray({ tags: ['a'], items: [] })).toBeNull();
  });
});

describe('diffContract', () => {
  it('reports only changed fields', () => {
    const base = {
      status: 200,
      mediaType: 'application/json',
      shape: { id: 'string' },
    };
    expect(diffContract(base, { ...base })).toEqual([]);
    expect(diffContract(base, { ...base, status: 404 })).toEqual([
      'status: expected 200 got 404',
    ]);
  });
});
