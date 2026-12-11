// POST /csp-reports — Content Security Policy violation reports, which
// browsers send for the policy `contentSecurityPolicy()` (app/router.js) adds
// to pages. They are logged, nothing else.

import { createController } from 'remix/router';

import logger from '#/utils/logger.server.js';
import { parseCspReports } from '#/libs/content-security-policy.server.js';
import { rateLimitMiddleware } from '#/libs/rate-limit.server.js';

import { routes } from '#/routes.js';

/** @param {import('remix/router').RequestContext} context */
async function action({ request }) {
  const reports = parseCspReports(await request.text());
  if (!reports) {
    return new Response('Bad Request: not a CSP report', {
      status: 400,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    });
  }

  for (const violation of reports.violations) {
    logger.warn(
      { cspViolation: violation },
      'Content Security Policy violation'
    );
  }
  if (reports.dropped > 0) {
    logger.warn(
      { dropped: reports.dropped },
      'Content Security Policy violations not logged (too many in one report)'
    );
  }
  return new Response(null, { status: 204 });
}

export default createController(routes.cspReports, {
  actions: {
    action: {
      middleware: [rateLimitMiddleware('csp-reports')],
      handler: action,
    },
  },
});
