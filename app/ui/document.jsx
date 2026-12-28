// app/ui/document.jsx
// The <html> shell of every page: classes, links and the color-mode script.
// Its scripts carry the request's CSP nonce (`getNonce`).

import { unsafeHTML } from 'remix/component';
import { ImportMap } from 'remix/component/server';

import { getAppContext } from '#/ui/app-context.jsx';
import { cx } from '#/ui/public/cx.js';
import { ANNOUNCER_ID } from '#/ui/public/navigation-feedback.js';

const HTML_CLASS =
  'dark:bg-dark-950 dark:text-dark-300 text-zinc-950 antialiased md:bg-zinc-100';

const INTER =
  'https://fonts.googleapis.com/css2?family=Inter:ital,opsz,wght@0,14..32,100..900;1,14..32,100..900&display=swap';

/**
 * Runs before first paint: applies the color mode the visitor chose (or the
 * OS preference) when it differs from the server's guess, and copies the
 * choice from localStorage into the `theme` cookie for the next request.
 */
const COLOR_MODE_SCRIPT = `
              (function() {
                try {
                  var cl = document.documentElement.classList;
                  var theme = localStorage.getItem('theme');
                  var serverTheme = cl.contains('dark') ? 'dark' : 'light';
                  var prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
                  var resolvedTheme = theme === 'dark' ? 'dark' 
                    : theme === 'light' ? 'light' 
                    : (prefersDark ? 'dark' : 'light');
                  
                  // Only update if server and client theme differ
                  if (resolvedTheme === 'dark' && serverTheme !== 'dark') {
                    cl.add('dark');
                  } else if (resolvedTheme === 'light' && serverTheme === 'dark') {
                    cl.remove('dark');
                  }
                  
                  // Sync cookie with localStorage for next server render
                  var currentCookie = document.cookie.match(/(?:^|; )theme=([^;]*)/);
                  var cookieTheme = currentCookie ? currentCookie[1] : null;
                  if (theme && theme !== 'system' && cookieTheme !== theme) {
                    document.cookie = 'theme=' + theme + ';path=/;max-age=31536000;SameSite=Lax';
                  }
                } catch (e) {}
              })();
            `;

/**
 * @typedef {object} DocumentAssets
 * @property {import('remix/assets').ScriptEntry} scriptEntry the browser
 *   entry (`app/ui/public/entry.js`)
 * @property {string} stylesheetHref the Tailwind build of app/styles/app.css
 */

/**
 * The document every Remix page renders in. `lang` and the `dark` class come
 * from the surrounding `AppContext`.
 *
 * @param {import('remix/component').Handle<{
 *   assets: DocumentAssets,
 *   title?: string,
 *   description?: string,
 *   head?: import('remix/component').RemixNode,
 *   htmlClass?: string,
 *   bodyClass?: string,
 *   children?: import('remix/component').RemixNode,
 * }>} handle `htmlClass` and `bodyClass` replace React Router's
 *   `handle.htmlClass` / `handle.bodyClass` route exports.
 */
export function Document(handle) {
  return () => {
    const { assets, title, description, head, htmlClass, bodyClass, children } =
      handle.props;
    const { locale, colorMode, nonce } = getAppContext(handle);
    const { scriptEntry, stylesheetHref } = assets;

    return (
      <html
        lang={locale}
        className={cx(HTML_CLASS, htmlClass, colorMode === 'dark' && 'dark')}
      >
        <head>
          <meta charSet="utf-8" />
          <meta name="viewport" content="width=device-width, initial-scale=1" />
          {title == null ? null : <title>{title}</title>}
          {description == null ? null : (
            <meta name="description" content={description} />
          )}
          <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
          <link rel="preconnect" href="https://fonts.googleapis.com" />
          <link
            rel="preconnect"
            href="https://fonts.gstatic.com"
            crossOrigin="anonymous"
          />
          <link rel="stylesheet" href={INTER} />
          <link rel="stylesheet" href={stylesheetHref} />
          {head}
          <script nonce={nonce} innerHTML={unsafeHTML(COLOR_MODE_SCRIPT)} />
          <ImportMap value={scriptEntry.importMap} />
          {scriptEntry.preloads.map((href) => (
            <link key={href} rel="modulepreload" href={href} nonce={nonce} />
          ))}
          <script type="module" src={scriptEntry.href} nonce={nonce} />
        </head>
        <body className={bodyClass || undefined}>
          {children}
          {/* Filled by navigation-feedback.js after client navigations. */}
          <div id={ANNOUNCER_ID} aria-live="polite" className="sr-only" />
        </body>
      </html>
    );
  };
}
