// app/core/extensions/package-meta.test.js
import { describe, it } from 'node:test';

import { expect } from 'remix/assert';

import {
  assertSlugMatchesFolder,
  mergeExtensionPackage,
  parseExtensionContract,
  parseExtensionPackage,
} from '#/core/extensions/package-meta.js';

const validPkg = {
  name: '@acme/demo-plugin',
  version: '1.0.0',
  description: 'Captures events',
  bermooda: {
    title: 'Demo Plugin',
    slug: 'demo-plugin',
    engine: '>=1.0.0',
  },
};

describe('parseExtensionPackage', () => {
  it('maps name/version/description/title/slug/engine/contract', () => {
    expect(parseExtensionPackage(validPkg)).toEqual({
      id: '@acme/demo-plugin',
      version: '1.0.0',
      description: 'Captures events',
      title: 'Demo Plugin',
      slug: 'demo-plugin',
      engine: '>=1.0.0',
      contract: 1,
    });
  });

  it('reads bermooda.contract', () => {
    expect(
      parseExtensionPackage({
        ...validPkg,
        bermooda: { ...validPkg.bermooda, contract: 2 },
      }).contract
    ).toBe(2);
  });

  it('throws when bermooda.contract is not a known contract', () => {
    for (const contract of [3, '2', 0, null]) {
      expect(() =>
        parseExtensionPackage({
          ...validPkg,
          bermooda: { ...validPkg.bermooda, contract },
        })
      ).toThrow(/bermooda\.contract/);
    }
  });

  it('includes bermooda.settings when present', () => {
    const settings = [{ key: 'apiKey', label: 'API Key', type: 'text' }];
    expect(
      parseExtensionPackage({
        ...validPkg,
        bermooda: { ...validPkg.bermooda, settings },
      }).settings
    ).toEqual(settings);
  });

  it('throws when name/version/title/slug missing', () => {
    expect(() => parseExtensionPackage({ ...validPkg, name: '' })).toThrow(
      /name/
    );
    expect(() =>
      parseExtensionPackage({
        ...validPkg,
        bermooda: { title: 'X', slug: '' },
      })
    ).toThrow(/slug/);
  });

  it('throws when slug is not lowercase-hyphenated', () => {
    expect(() =>
      parseExtensionPackage({
        ...validPkg,
        bermooda: { title: 'X', slug: 'Sample_Analytics', engine: '>=1.0.0' },
      })
    ).toThrow(/slug/);
  });

  it('throws when bermooda.engine is missing', () => {
    expect(() =>
      parseExtensionPackage({
        ...validPkg,
        bermooda: { title: 'Demo Plugin', slug: 'demo-plugin' },
      })
    ).toThrow(/engine/);
  });
});

describe('mergeExtensionPackage', () => {
  it('lets package identity win over runtime fields', () => {
    const merged = mergeExtensionPackage(validPkg, {
      id: 'wrong',
      title: 'Wrong',
      hooks: { 'order.created': () => {} },
    });
    expect(merged.id).toBe('@acme/demo-plugin');
    expect(merged.title).toBe('Demo Plugin');
    expect(typeof merged.hooks['order.created']).toBe('function');
  });
});

describe('assertSlugMatchesFolder', () => {
  it('throws when folder !== slug', () => {
    expect(() =>
      assertSlugMatchesFolder('demo-plugin', 'other', 'plugin')
    ).toThrow(/demo-plugin/);
  });
});

describe('parseExtensionContract', () => {
  it('defaults to contract 1 (React) when the field is missing', () => {
    expect(parseExtensionContract(undefined)).toBe(1);
  });

  it('accepts 1 and 2', () => {
    expect(parseExtensionContract(1)).toBe(1);
    expect(parseExtensionContract(2)).toBe(2);
  });
});
