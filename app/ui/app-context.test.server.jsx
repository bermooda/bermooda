import { describe, it } from 'node:test';

import { expect } from 'remix/assert';
import { renderToString } from 'remix/component/server';

import {
  AppContext,
  createAppContextValue,
  getColorMode,
  getFormatPrice,
  getLocale,
  getT,
} from '#/ui/app-context.jsx';

/** Prints what the readers return, to check them from inside a render. */
function Probe(handle) {
  return () => {
    const t = getT(handle);
    const formatPrice = getFormatPrice(handle);
    return (
      <p>
        {[
          getLocale(handle),
          getColorMode(handle) ?? 'none',
          t('greeting', { name: 'Ada' }),
          formatPrice(123456),
        ].join('|')}
      </p>
    );
  };
}

describe('createAppContextValue', () => {
  it('translates with the catalog and formats in the locale and currency', () => {
    const value = createAppContextValue({
      locale: 'de',
      messages: { greeting: 'Hallo {name}' },
      currency: 'EUR',
      colorMode: 'dark',
    });

    expect(value.t('greeting', { name: 'Ada' })).toBe('Hallo Ada');
    expect(value.t('missing.key')).toBe('missing.key');
    expect(value.formatPrice(123456)).toBe('1.234,56\u00a0€');
    expect(value.formatPrice(500, 'USD')).toBe('5,00\u00a0$');
    expect(value.colorMode).toBe('dark');
  });

  it('defaults to English, USD and no color mode', () => {
    const value = createAppContextValue();
    expect(value).toMatchObject({
      locale: 'en',
      currency: 'USD',
      colorMode: null,
    });
    expect(value.formatPrice(1999)).toBe('$19.99');
  });
});

describe('AppContext', () => {
  it('provides the value to components below it', async () => {
    const value = createAppContextValue({
      locale: 'de',
      messages: { greeting: 'Hallo {name}' },
      currency: 'EUR',
      colorMode: 'light',
    });

    const html = await renderToString(
      <AppContext value={value}>
        <div>
          <Probe />
        </div>
      </AppContext>
    );

    expect(html).toBe('<div><p>de|light|Hallo Ada|1.234,56\u00a0€</p></div>');
  });

  it('falls back to the defaults outside a provider', async () => {
    const html = await renderToString(<Probe />);
    expect(html).toBe('<p>en|none|greeting|$1,234.56</p>');
  });
});
