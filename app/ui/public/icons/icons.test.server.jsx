import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';

import { expect } from 'remix/assert';
import { clientEntry } from 'remix/component';
import { renderToString } from 'remix/component/server';

import * as outline24 from '#/ui/public/icons/outline-24.js';
import * as solid20 from '#/ui/public/icons/solid-20.js';
import * as solid24 from '#/ui/public/icons/solid-24.js';
import {
  collectIconNames,
  iconFile,
  parseSvg,
} from '../../../../scripts/generate-icons.mjs';

const GENERATED = {
  '24/outline': outline24,
  '24/solid': solid24,
  '20/solid': solid20,
};

/**
 * `<svg>` attributes (sorted) and inner markup, so Remix's serialization and
 * the Heroicons SVG file compare equal when they describe the same SVG.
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
    it(`render the heroicons/${set} SVG`, async () => {
      for (const [name, Icon] of Object.entries(icons)) {
        const { attrs, body } = parseSvg(
          readFileSync(iconFile(set, name), 'utf8')
        );
        const svg = Object.entries({ ...attrs, class: 'size-5' })
          .map(([key, value]) => ` ${key}="${value}"`)
          .join('');
        const remix = await renderToString(<Icon className="size-5" />);
        expect(normalize(remix), name).toEqual(
          normalize(`<svg${svg}>${body}</svg>`)
        );
      }
    });
  }

  it('survive being island props (no unsafeHTML)', async () => {
    const Island = clientEntry(import.meta.url, function Island(handle) {
      return () => <span>{handle.props.children}</span>;
    });
    const html = await renderToString(
      <Island>
        <outline24.TrashIcon className="h-4 w-4" />
      </Island>
    );
    const data = JSON.parse(
      html.match(
        /<script type="application\/json" id="rmx-data">(.*?)<\/script>/
      )[1]
    );
    const [island] = Object.values(data.h);
    expect(island.props.children.type).toBe('svg');
    expect(island.props.children.props.children[0].type).toBe('path');
  });

  it('let props override the defaults', async () => {
    const html = await renderToString(
      <outline24.Bars3Icon aria-hidden="false" style="color:red" />
    );
    expect(html).toContain('aria-hidden="false"');
    expect(html).not.toContain('aria-hidden="true"');
    expect(html).toContain('style="color:red"');
  });

  it('cover every icon app/ imports from the kit', () => {
    const app = path.resolve(import.meta.dirname, '../../..');
    const used = collectIconNames([app]);
    for (const [set, names] of Object.entries(used)) {
      const missing = [...names].filter((name) => !GENERATED[set][name]);
      expect(missing, `run npm run icons:generate (${set})`).toEqual([]);
    }
  });
});
