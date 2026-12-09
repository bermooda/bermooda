// app/core/i18n/index.test.js
import { describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { negotiateAcceptLanguage, translate } from '#/core/i18n/index.js';

// ---------------------------------------------------------------------------
// translate — pure function
// ---------------------------------------------------------------------------

describe('translate', () => {
  it('returns the key when messages is empty', () => {
    expect(translate('greeting')).toBe('greeting');
  });

  it('returns the key when key is not found in messages', () => {
    expect(translate('missing', {}, { greeting: 'Hello' })).toBe('missing');
  });

  it('returns the message value without substitution when no params', () => {
    expect(translate('greeting', {}, { greeting: 'Hello there' })).toBe(
      'Hello there'
    );
  });

  it('substitutes {param} placeholders', () => {
    expect(
      translate('welcome', { name: 'Alice' }, { welcome: 'Hello {name}!' })
    ).toBe('Hello Alice!');
  });

  it('substitutes multiple different placeholders', () => {
    expect(
      translate(
        'msg',
        { count: 3, item: 'apples' },
        { msg: '{count} {item} remain' }
      )
    ).toBe('3 apples remain');
  });

  it('leaves unknown placeholder tokens as-is', () => {
    expect(
      translate('msg', { name: 'Bob' }, { msg: 'Hi {name}, your age is {age}' })
    ).toBe('Hi Bob, your age is {age}');
  });

  it('handles numeric param values', () => {
    expect(translate('count', { n: 42 }, { count: 'Total: {n}' })).toBe(
      'Total: 42'
    );
  });

  it('traverses nested objects via dot-notation', () => {
    expect(
      translate(
        'admin.topbar.switchLocale',
        {},
        { admin: { topbar: { switchLocale: 'Switch locale' } } }
      )
    ).toBe('Switch locale');
  });

  it('prefers nested keys over flat dotted keys', () => {
    expect(
      translate(
        'nav.home',
        {},
        { 'nav.home': 'Flat', 'nav': { home: 'Nested' } }
      )
    ).toBe('Nested');
  });

  it('falls back to a flat dotted key when nested traversal misses', () => {
    expect(translate('cart.empty', {}, { 'cart.empty': 'Empty' })).toBe(
      'Empty'
    );
  });

  it('returns the key when nested traversal lands on a non-string', () => {
    expect(translate('admin', {}, { admin: { topbar: 'x' } })).toBe('admin');
  });
});

// ---------------------------------------------------------------------------
// negotiateAcceptLanguage
// ---------------------------------------------------------------------------

describe('negotiateAcceptLanguage', () => {
  const supported = ['en', 'de', 'fr', 'pt-BR'];

  for (const [header, expected] of [
    ['de-CH,de;q=0.9', 'de'],
    ['es-ES,es;q=0.9,fr;q=0.8', 'fr'],
    ['en;q=0.1, fr;q=0.7, de;q=0.7', 'fr'],
    ['pt-br', 'pt-BR'],
    ['pt_BR', 'pt-BR'],
    ['FR-ca', 'fr'],
  ]) {
    it(`${header} → ${expected}`, () => {
      expect(negotiateAcceptLanguage(header, supported)).toBe(expected);
    });
  }

  for (const [header] of [
    ['', 'empty header'],
    ['*', 'wildcard only'],
    ['es, ja;q=0.5', 'no supported range'],
    ['de;q=0, es', 'q=0 excludes a range'],
    ['de;q=abc', 'malformed q-value'],
  ]) {
    it(`returns null for ${JSON.stringify(header)} (%s)`, () => {
      expect(negotiateAcceptLanguage(header, supported)).toBeNull();
    });
  }

  it('returns null without supported locales', () => {
    expect(negotiateAcceptLanguage('de', [])).toBeNull();
  });
});
