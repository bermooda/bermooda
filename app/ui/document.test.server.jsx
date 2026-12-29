import { describe, it } from 'node:test';

import { expect } from 'remix/assert';
import { renderToString } from 'remix/component/server';

import { AppContext, createAppContextValue } from '#/ui/app-context.jsx';
import { Document } from '#/ui/document.jsx';

/** @type {import('#/ui/document.jsx').DocumentAssets} */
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
    expect(html).toContain(
      '<body class="h-full"><main>page</main><div id="page-announcer" aria-live="polite" class="sr-only"></div></body>'
    );
  });

  it('leaves out the dark class, title and body class when not set', async () => {
    const html = await render(<Document assets={assets} />, {
      colorMode: 'light',
    });

    expect(html).toContain(
      '<html lang="en" class="dark:bg-dark-950 dark:text-dark-300 text-zinc-950 antialiased md:bg-zinc-100">'
    );
    expect(html).not.toContain('<title>');
    expect(html).toContain('<body><div id="page-announcer"');
  });

  it('stamps the CSP nonce of the AppContext on its scripts and preloads', async () => {
    const html = await renderToString(
      <AppContext value={{ ...createAppContextValue(), nonce: 'n0nce' }}>
        <Document assets={assets} />
      </AppContext>
    );

    expect(html).toMatch(/<script nonce="n0nce">\s*\(function\(\)/);
    expect(html).toContain(
      '<link rel="modulepreload" href="/_assets/npm/x.js" nonce="n0nce" />'
    );
    expect(html).toContain(
      '<script type="module" src="/_assets/app/ui/public/entry.js" nonce="n0nce"></script>'
    );
  });

  it('inlines the color-mode script', async () => {
    const html = await render(<Document assets={assets} />);

    const script = html.match(/<script>([\s\S]*?)<\/script>/)?.[1];
    expect(script).toContain("localStorage.getItem('theme')");
    expect(script).toContain("document.cookie = 'theme=' + theme");
  });
});
