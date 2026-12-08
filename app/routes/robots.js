// GET /robots.txt

import { createController } from 'remix/router';

import { buildRobotsTxt } from '#/core/seo/index.server.js';

import { routes } from '#/routes.js';

/**
 * Serve robots.txt with crawl rules and sitemap reference.
 */
async function index({ request }) {
  const body = await buildRobotsTxt(request);

  return new Response(body, {
    status: 200,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'public, max-age=300',
    },
  });
}

export default createController(routes.robots, { actions: { index } });
