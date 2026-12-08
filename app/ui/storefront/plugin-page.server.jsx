// app/ui/storefront/plugin-page.server.jsx
// The `/apps/:pluginId/*` dispatcher's pages: a plugin's storefront route
// `Component`, or a status message, inside the theme's `Layout`. The only
// route-owned `Layout`: plugin pages are not theme pages.

import { getStorefrontComponent } from '#/core/themes/storefront-components/index.js';

import { renderPage } from '#/ui/page.server.jsx';
import { StorefrontContext } from '#/ui/storefront/context.jsx';
import { StorefrontKey } from '#/ui/storefront/page.server.jsx';

/**
 * @param {import('remix/component').Handle<{ title: string, children?: import('remix/component').RemixNode }>} handle
 */
function StorefrontMessage(handle) {
  return () => (
    <div className="mx-auto max-w-3xl px-4 py-14 sm:px-6 lg:px-8 lg:py-20">
      <div className="rounded-3xl border border-stone-200 bg-white p-8 shadow-sm">
        <h1 className="font-serif text-3xl tracking-tight text-stone-900">
          {handle.props.title}
        </h1>
        <div className="mt-3 text-sm leading-6 text-stone-600">
          {handle.props.children}
        </div>
      </div>
    </div>
  );
}

/** @type {Record<string, (pluginId: string) => import('remix/component').RemixNode>} */
const MESSAGES = {
  'not-found': (pluginId) => (
    <>
      No plugin with ID <span className="font-mono">{pluginId}</span> is
      registered.
    </>
  ),
  'disabled': () =>
    "This plugin's storefront pages are unavailable until the plugin is enabled in admin.",
  'no-storefront-routes': () => 'This plugin has no storefront pages.',
  'no-match': () => 'This plugin has no storefront page for this path.',
};

/**
 * @typedef {object} PluginPage
 * @property {'ok' | 'not-found' | 'disabled' | 'no-storefront-routes' | 'no-match'} status
 * @property {string} pluginId
 * @property {{ title: string } | null} manifest
 * @property {Function} [Component] the route's component (`ok`)
 * @property {Record<string, unknown>} [props] its props: `loaderData`,
 *   `actionData`, `params`
 */

/**
 * @param {import('remix/router').RequestContext} context
 * @param {PluginPage} page
 * @param {{ status?: number }} [options]
 */
export function renderPluginPage(context, page, options = {}) {
  const storefront = context.get(StorefrontKey);
  const pluginTitle = page.manifest?.title ?? page.pluginId;
  const { Component } = page;
  const content =
    page.status === 'ok' && Component ? (
      <Component {...page.props} />
    ) : (
      <StorefrontMessage
        title={page.status === 'not-found' ? 'Plugin not found' : pluginTitle}
      >
        {(MESSAGES[page.status] ?? MESSAGES['no-match'])(page.pluginId)}
      </StorefrontMessage>
    );
  const Layout = getStorefrontComponent('Layout', storefront.themeId);

  return renderPage(
    context,
    <StorefrontContext value={storefront}>
      {Layout ? <Layout>{content}</Layout> : content}
    </StorefrontContext>,
    {
      status: options.status,
      title: `${pluginTitle} — Storefront`,
      description: `Storefront page for plugin ${pluginTitle}`,
    }
  );
}
