// app/ui/page.server.jsx
// Renders Remix pages: the page inside `AppContext` and `Document`, as an HTML
// response through `context.render` (the `render({ assets })` middleware).

import { renderToString } from 'remix/component/server';
import { getCspNonce } from 'remix/middleware/csp';
import { createContextKey } from 'remix/router';

import { getThemeFromRequest } from '#/utils/theme.server.js';

import { getDocumentAssets } from '#/assets.server.js';
import { AppContext, createAppContextValue } from '#/ui/app-context.jsx';
import { Document } from '#/ui/document.jsx';
import { ErrorPage, NotFoundPage } from '#/ui/error-page.jsx';

/**
 * Request context key for the page's `AppContextValue`. Surface middleware
 * (storefront, admin) sets it once it knows the locale, catalog and currency;
 * without it pages render in the default locale with an empty catalog.
 *
 * @type {import('remix/router').ContextKey<import('#/ui/app-context.jsx').AppContextValue>}
 */
export const AppContextKey = createContextKey();

/**
 * The `AppContextValue` of a request: the one surface middleware set, or the
 * defaults with the color mode from the `theme` cookie; with the request's
 * CSP nonce (`contentSecurityPolicy()` in app/router.js).
 *
 * @param {import('remix/router').RequestContext} context
 * @returns {import('#/ui/app-context.jsx').AppContextValue}
 */
export function getRequestAppContext(context) {
  const value = context.has(AppContextKey)
    ? context.get(AppContextKey)
    : createAppContextValue({
        colorMode: getThemeFromRequest(context.request),
      });
  return { ...value, nonce: getCspNonce(context) };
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
  return renderPage(context, <NotFoundPage />, {
    status: 404,
    title: 'Page not found',
  });
}

/**
 * The error page for an expected error `status` (4xx), as the React Router
 * ErrorBoundary showed a thrown `Response`: `404` for not found, `Error`
 * otherwise.
 *
 * @param {import('remix/router').RequestContext} context
 * @param {number} status
 */
export function renderStatusPage(context, status) {
  if (status === 404) return renderNotFoundPage(context);
  return renderPage(
    context,
    <ErrorPage message="Error" details="An unexpected error occurred." />,
    { status, title: 'Error' }
  );
}

/**
 * Renders the 500 page for `errorMiddleware`, without `context.render`: the
 * error may have come from the render middleware itself. Development shows
 * the error message and stack, like the React Router ErrorBoundary.
 *
 * @param {import('remix/router').RequestContext} context
 * @param {unknown} error
 * @returns {Promise<Response>}
 */
export async function renderErrorPage(context, error) {
  const showError =
    process.env.NODE_ENV === 'development' && error instanceof Error;
  const assets = await getDocumentAssets();
  const html = await renderToString(
    <AppContext value={getRequestAppContext(context)}>
      <Document assets={assets} title="Error">
        <ErrorPage
          message="Oops!"
          details={showError ? error.message : 'An unexpected error occurred.'}
          stack={showError ? error.stack : undefined}
        />
      </Document>
    </AppContext>,
    { nonce: getCspNonce(context) }
  );
  return new Response(`<!DOCTYPE html>${html}`, {
    status: 500,
    headers: { 'Content-Type': 'text/html; charset=utf-8' },
  });
}
