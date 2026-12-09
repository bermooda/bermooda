import { describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { cx } from '#/ui/public/cx.js';

describe('cx', () => {
  it('joins truthy class names and skips falsy ones', () => {
    expect(cx('a', false, null, undefined, '', 'b')).toBe('a b');
    const [off, on] = [false, true];
    expect(cx('a', off && 'b', on && 'c')).toBe('a c');
  });

  it('flattens nested arrays and, like clsx, skips 0', () => {
    expect(cx(['a', ['b', false]], 0, 1, 'c')).toBe('a b 1 c');
  });

  it('returns an empty string for nothing', () => {
    expect(cx()).toBe('');
    expect(cx(false, [null])).toBe('');
  });
});
