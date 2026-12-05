import path from 'node:path';

import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { renderToString } from 'remix/component/server';
import { describe, expect, it } from 'vitest';

import * as outline24 from '#/ui/public/icons/outline-24';
import * as solid20 from '#/ui/public/icons/solid-20';
import * as solid24 from '#/ui/public/icons/solid-24';
import { collectIconNames, SETS } from '../../../../scripts/generate-icons.mjs';

const GENERATED = {
  '24/outline': outline24,
  '24/solid': solid24,
  '20/solid': solid20,
};

/**
 * `<svg>` attributes (sorted) and inner markup, so React's and Remix's
 * serializations compare equal when they describe the same SVG.
 *
 * @param {string} html
 */
function normalize(html) {
  const [, open, body] = html.match(/^<svg([^>]*?)\s*\/?>([\s\S]*)<\/svg>$/);
  const attrs = [...open.matchAll(/([\w:-]+)="([^"]*)"/g)]
    .map((m) => `${m[1]}=${m[2]}`)
    .sort();
  return { attrs, body };
}

describe('generated icons', () => {
  for (const [set, icons] of Object.entries(GENERATED)) {
    it(`render the @heroicons/react/${set} markup`, async () => {
      const heroicons = SETS[set].components;
      for (const [name, Icon] of Object.entries(icons)) {
        const react = renderToStaticMarkup(
          createElement(heroicons[name], { className: 'size-5' })
        );
        const remix = await renderToString(<Icon className="size-5" />);
        expect(normalize(remix), name).toEqual(normalize(react));
      }
    });
  }

  it('let props override the defaults', async () => {
    const html = await renderToString(
      <outline24.Bars3Icon aria-hidden="false" style="color:red" />
    );
    expect(html).toContain('aria-hidden="false"');
    expect(html).not.toContain('aria-hidden="true"');
    expect(html).toContain('style="color:red"');
  });

  it('cover every icon app/ imports from @heroicons/react', () => {
    const app = path.resolve(import.meta.dirname, '../../..');
    const used = collectIconNames([app]);
    for (const [set, names] of Object.entries(used)) {
      const missing = [...names].filter((name) => !GENERATED[set][name]);
      expect(missing, `run npm run icons:generate (${set})`).toEqual([]);
    }
  });
});
