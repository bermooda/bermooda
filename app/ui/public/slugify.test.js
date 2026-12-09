import { describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { slugify } from '#/ui/public/slugify.js';

describe('slugify', () => {
  it('lowercases and hyphenates text', () => {
    expect(slugify('Bamboo Bluetooth Speaker')).toBe(
      'bamboo-bluetooth-speaker'
    );
  });

  it('strips accents and special characters', () => {
    expect(slugify('Café & Tea — Organic!')).toBe('cafe-tea-organic');
  });

  it('trims leading and trailing hyphens', () => {
    expect(slugify('  Hello World  ')).toBe('hello-world');
  });
});
