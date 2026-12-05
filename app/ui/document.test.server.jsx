import { readFileSync } from 'node:fs';

import { renderToString } from 'remix/component/server';
import { describe, expect, it } from 'vitest';

import { AppContext, createAppContextValue } from '#/ui/app-context';
import { Document } from '#/ui/document';

/** @type {import('#/ui/document').DocumentAssets} */
const assets = {
  scriptEntry: {
    href: '/_assets/app/ui/public/entry.js',
    importMap: { imports: { remix: '/_assets/npm/remix/index.js' } },
    preloads: ['/_assets/app/ui/public/entry.js', '/_assets/npm/x.js'],
  },
  stylesheetHref: '/_assets/styles/app.css',
};

/**
 * @param {import('remix/component').RemixNode} node
 * @param {Parameters<typeof createAppContextValue>[0]} [context]
 */
function render(node, context) {
  return renderToString(
    <AppContext value={createAppContextValue(context)}>{node}</AppContext>
  );
}

describe('Document', () => {
  it('renders the shell of app/root.jsx with the page inside', async () => {
    const html = await render(
      <Document
        assets={assets}
        title="Orders"
        description="All orders"
        htmlClass="h-full"
        bodyClass="h-full"
      >
        <main>page</main>
      </Document>,
      { locale: 'de', colorMode: 'dark' }
    );

    expect(html).toContain(
      '<html lang="de" class="dark:bg-dark-950 dark:text-dark-300 text-zinc-950 antialiased md:bg-zinc-100 h-full dark">'
    );
    expect(html).toContain('<title>Orders</title>');
    expect(html).toContain('<meta name="description" content="All orders" />');
    expect(html).toContain('href="/favicon.svg"');
    expect(html).toContain(
      'href="https://fonts.googleapis.com/css2?family=Inter:ital,opsz,wght@0,14..32,100..900;1,14..32,100..900&amp;display=swap"'
    );
    expect(html).toContain(
      '<link rel="stylesheet" href="/_assets/styles/app.css" />'
    );
    expect(html).toContain(
      '{"imports":{"remix":"/_assets/npm/remix/index.js"}}'
    );
    expect(html).toContain(
      '<link rel="modulepreload" href="/_assets/npm/x.js" />'
    );
    expect(html).toContain(
      '<script type="module" src="/_assets/app/ui/public/entry.js"></script>'
    );
    expect(html).toContain('<body class="h-full"><main>page</main></body>');
  });

  it('leaves out the dark class, title and body class when not set', async () => {
    const html = await render(<Document assets={assets} />, {
      colorMode: 'light',
    });

    expect(html).toContain(
      '<html lang="en" class="dark:bg-dark-950 dark:text-dark-300 text-zinc-950 antialiased md:bg-zinc-100">'
    );
    expect(html).not.toContain('<title>');
    expect(html).toContain('<body></body>');
  });

  it('inlines the color-mode script of app/root.jsx verbatim', async () => {
    const root = readFileSync(new URL('../root.jsx', import.meta.url), 'utf8');
    const script = root.match(/__html: `([\s\S]*?)`,/)[1];

    const html = await render(<Document assets={assets} />);

    expect(html).toContain(`<script>${script}</script>`);
  });
});
