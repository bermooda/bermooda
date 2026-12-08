// app/ui/storefront/page.server.jsx
// Renders storefront pages with the active theme's components, and turns the
// page functions of `#/core/storefront` into Remix controller actions.

import { createContextKey } from 'remix/router';

import { getCustomerSession } from '#/libs/auth/customer/index.server.js';
import { loadStorefrontPageContext } from '#/core/storefront/page-context.server.js';
import { getStorefrontComponent } from '#/core/themes/storefront-components/index.js';

import { ErrorPage } from '#/ui/error-page.jsx';
import { renderPage } from '#/ui/page.server.jsx';
import { StorefrontContext } from '#/ui/storefront/context.jsx';
import { StorefrontHead, metaTitle } from '#/ui/storefront/head.jsx';

/**
 * Request context key for the storefront layout data (`getStorefront(handle)`
 * in theme components). The storefront middleware sets it.
 *
 * @type {import('remix/router').ContextKey<import('#/ui/storefront/context.jsx').StorefrontContextValue>}
 */
export const StorefrontKey = createContextKey();

/**
 * @typedef {object} StorefrontPageOptions
 * @property {number} [status]
 * @property {HeadersInit} [headers]
 * @property {string | ((data: Record<string, any>) => string)} [title]
 *   when `data.metaTags` has no title
 * @property {string} [description]
 * @property {import('#/ui/storefront/head.jsx').MetaTag[]} [metaTags] when
 *   `data.metaTags` is missing
 * @property {boolean} [account] the protected account area: wrap the page
 *   in the theme's `AccountLayout` and pass it the signed-in `customer`
 */

/**
 * Renders the theme component `name` with `data` (page data from
 * `#/core/storefront`, minus `themeId`) as its props. `data.metaTags` and
 * `data.jsonLd` also go into the document head.
 *
 * @param {import('remix/router').RequestContext} context
 * @param {string | Function} name a theme component (`HomePage`,
 *   `CartPage`, …), or a core page component
 * @param {Record<string, any>} data
 * @param {StorefrontPageOptions} [options]
 * @returns {Promise<Response>}
 */
export async function renderStorefrontPage(
  context,
  name,
  data = {},
  options = {}
) {
  const storefront = context.get(StorefrontKey);
  const { themeId: _themeId, ...props } = data;
  if (options.account) props.customer = storefront.customer;
  const Page =
    typeof name === 'function'
      ? name
      : getStorefrontComponent(name, storefront.themeId);
  if (!Page) return renderMissingTheme(context, String(name));

  let page = <Page {...props} />;
  if (options.account) {
    const AccountLayout = getStorefrontComponent(
      'AccountLayout',
      storefront.themeId
    );
    if (!AccountLayout) return renderMissingTheme(context, 'AccountLayout');
    page = <AccountLayout customer={storefront.customer}>{page}</AccountLayout>;
  }

  const metaTags = props.metaTags ?? options.metaTags;
  return renderPage(
    context,
    <StorefrontContext value={storefront}>{page}</StorefrontContext>,
    {
      status: options.status,
      headers: options.headers,
      title:
        metaTitle(metaTags) ??
        (typeof options.title === 'function'
          ? options.title(props)
          : options.title),
      description: options.description,
      head: <StorefrontHead metaTags={metaTags} jsonLd={props.jsonLd} />,
    }
  );
}

/**
 * The theme's `NotFoundPage` with status 404.
 *
 * @param {import('remix/router').RequestContext} context
 * @returns {Promise<Response>}
 */
export async function renderStorefrontNotFound(context) {
  const data = await loadStorefrontPageContext(context.request);
  return renderStorefrontPage(context, 'NotFoundPage', data, {
    status: 404,
    title: '404 - Page Not Found',
    description: 'The page you are looking for does not exist.',
  });
}

/**
 * No registered theme provides the component: no theme is installed, or the
 * active one was skipped (Admin → Themes lists why).
 *
 * @param {import('remix/router').RequestContext} context
 * @param {string} name
 */
function renderMissingTheme(context, name) {
  return renderPage(
    context,
    <ErrorPage
      message="Storefront unavailable"
      details={`The active storefront theme does not provide ${name}. Install or activate a theme in Admin → Themes.`}
    />,
    { status: 503, title: 'Storefront unavailable' }
  );
}

/**
 * @typedef {(args: {
 *   request: Request,
 *   params: Record<string, string | undefined>,
 *   headers: Headers,
 * }) => Promise<unknown>} PageFunction
 */

/**
 * @typedef {object} StorefrontPageDefinition
 * @property {PageFunction} load page data, or a `Response` (a redirect, or a
 *   404 that renders the theme's `NotFoundPage`)
 * @property {PageFunction} [action] the form handler: a `Response` (usually a
 *   redirect) is returned as is; data, or React Router `data()` from
 *   `handleError`, re-renders the page with it as `actionData`
 * @property {StorefrontPageOptions['title']} [title]
 * @property {StorefrontPageOptions['metaTags']} [metaTags]
 * @property {boolean} [account]
 */

/**
 * Controller actions for a storefront page: `get` loads and renders the theme
 * component `name`, `post` runs the page's action and re-renders.
 *
 * @param {string | Function} name
 * @param {StorefrontPageDefinition} definition
 */
export function storefrontPage(
  name,
  { load, action, title, metaTags, account }
) {
  /**
   * @param {import('remix/router').RequestContext} context
   * @param {{ actionData?: unknown, status?: number, headers?: Headers }} [submission]
   */
  async function render(context, submission = {}) {
    // The action's cookies, then the load's.
    const headers = new Headers(submission.headers);
    const result = await load({
      request: context.request,
      params: context.params,
      headers,
    });
    if (result instanceof Response) {
      return pageResponse(context, result, headers);
    }
    const data =
      submission.actionData === undefined
        ? result
        : { ...result, actionData: submission.actionData };
    return renderStorefrontPage(context, name, data, {
      status: submission.status,
      headers,
      title,
      metaTags,
      account,
    });
  }

  return {
    /** @param {import('remix/router').RequestContext} context */
    get: (context) => render(context),

    /** @param {import('remix/router').RequestContext} context */
    async post(context) {
      if (!action) {
        return new Response('Method Not Allowed', {
          status: 405,
          headers: { Allow: 'GET, HEAD' },
        });
      }
      const headers = new Headers();
      const result = await action({
        request: context.request,
        params: context.params,
        headers,
      });
      if (result instanceof Response) {
        return pageResponse(context, result, headers);
      }
      // The action may have changed the customer (a profile edit): the
      // account chrome shows them as they are now.
      if (account) await refreshCustomer(context);
      if (isReactRouterData(result)) {
        return render(context, {
          actionData: result.data,
          status: result.init?.status ?? 400,
          headers,
        });
      }
      return render(context, { actionData: result, headers });
    },
  };
}

/**
 * Reads the signed-in customer again into the storefront layout data.
 *
 * @param {import('remix/router').RequestContext} context
 */
async function refreshCustomer(context) {
  const session = await getCustomerSession(context.request);
  if (!session?.user) return;
  context.set(StorefrontKey, {
    ...context.get(StorefrontKey),
    customer: session.user,
  });
}

/**
 * A `Response` from a page function: 404 renders the theme's `NotFoundPage`,
 * everything else (redirects, other errors) is returned as is. Either way it
 * carries the `Set-Cookie` headers the page function added to `headers`.
 *
 * @param {import('remix/router').RequestContext} context
 * @param {Response} response
 * @param {Headers} headers
 */
async function pageResponse(context, response, headers) {
  if (response.status === 404) {
    return withSetCookies(await renderStorefrontNotFound(context), headers);
  }
  return withSetCookies(response, headers);
}

/**
 * `response` with the `Set-Cookie` headers of `headers` appended (a copy when
 * its headers are immutable).
 *
 * @param {Response} response
 * @param {Headers} headers
 * @returns {Response}
 */
export function withSetCookies(response, headers) {
  const cookies = headers.getSetCookie();
  if (cookies.length === 0) return response;
  try {
    for (const cookie of cookies) response.headers.append('Set-Cookie', cookie);
    return response;
  } catch {
    const copy = new Response(response.body, response);
    for (const cookie of cookies) copy.headers.append('Set-Cookie', cookie);
    return copy;
  }
}

/**
 * React Router's `data()` (what `handleError` returns).
 *
 * @param {unknown} value
 * @returns {value is { data: unknown, init: ResponseInit | null }}
 */
function isReactRouterData(value) {
  return (
    value != null &&
    typeof value === 'object' &&
    /** @type {{ type?: unknown }} */ (value).type === 'DataWithResponseInit'
  );
}
