// GET /sitemap.xml

import { createController } from 'remix/router';

import { buildSitemapXml } from '#/core/seo/index.server.js';

import { routes } from '#/routes.js';

/**
 * Serve sitemap.xml with catalog, CMS, and static routes.
 */
async function index({ request }) {
  const { xml, allowIndexing } = await buildSitemapXml({ request });

  if (!allowIndexing) {
    return new Response('Not found', { status: 404 });
  }

  const bytes = new TextEncoder().encode(xml).byteLength;

  return new Response(xml, {
    status: 200,
    headers: {
      'Content-Type': 'application/xml',
      'Content-Length': String(bytes),
      'Cache-Control': 'public, max-age=300',
    },
  });
}

export default createController(routes.sitemap, { actions: { index } });
