// app/ui/page.server.jsx
// Renders Remix pages: the page inside `AppContext` and `Document`, as an HTML
// response through `context.render` (the `render({ assets })` middleware).

import { createContextKey } from 'remix/router';

import { getThemeFromRequest } from '#/utils/theme.server';

import { getDocumentAssets } from '#/assets.server';
import { AppContext, createAppContextValue } from '#/ui/app-context';
import { Document } from '#/ui/document';
import { NotFoundPage } from '#/ui/error-page';

/**
 * Request context key for the page's `AppContextValue`. Surface middleware
 * (storefront, admin) sets it once it knows the locale, catalog and currency;
 * without it pages render in the default locale with an empty catalog.
 *
 * @type {import('remix/router').ContextKey<import('#/ui/app-context').AppContextValue>}
 */
export const AppContextKey = createContextKey();

/**
 * The `AppContextValue` of a request: the one surface middleware set, or the
 * defaults with the color mode from the `theme` cookie.
 *
 * @param {import('remix/router').RequestContext} context
 * @returns {import('#/ui/app-context').AppContextValue}
 */
export function getRequestAppContext(context) {
  if (context.has(AppContextKey)) return context.get(AppContextKey);
  return createAppContextValue({
    colorMode: getThemeFromRequest(context.request),
  });
}

/**
 * @typedef {object} PageOptions
 * @property {number} [status]
 * @property {HeadersInit} [headers]
 * @property {string} [title]
 * @property {string} [description]
 * @property {import('remix/component').RemixNode} [head]
 * @property {string} [htmlClass]
 * @property {string} [bodyClass]
 */

/**
 * Renders `page` as a complete document.
 *
 * @param {import('remix/router').RequestContext} context
 * @param {import('remix/component').RemixNode} page
 * @param {PageOptions} [options]
 * @returns {Promise<Response>}
 */
export async function renderPage(context, page, options = {}) {
  const { status, headers, ...documentProps } = options;
  const assets = await getDocumentAssets();
  return context.render(
    <AppContext value={getRequestAppContext(context)}>
      <Document assets={assets} {...documentProps}>
        {page}
      </Document>
    </AppContext>,
    { status, headers }
  );
}

/**
 * The router's answer to a URL nothing handles.
 *
 * @param {import('remix/router').RequestContext} context
 */
export function renderNotFoundPage(context) {
  return renderPage(context, <NotFoundPage />, { status: 404 });
}
