// GET /health — database check for deployments, behind X-Health-Token

import { redirect } from 'remix/response/redirect';
import { createController } from 'remix/router';

import logger from '#/utils/logger.server.js';
import db from '#/libs/db/index.server.js';
import { User } from '#/libs/db/schema/index.server.js';

import { routes } from '#/routes.js';

async function index({ request }) {
  // Only allow requests that present the configured health token
  const token = request.headers.get('X-Health-Token');
  if (token !== process.env.HEALTH_TOKEN) {
    return redirect('/404');
  }

  try {
    // Check database connectivity
    await db.$count(User);
    return Response.json(
      { status: 'ok', database: 'connected' },
      { status: 200 }
    );
  } catch (error) {
    // The error stays in the log: its message can name hosts and paths.
    logger.error({ err: error }, 'Healthcheck failed: database unreachable');
    return Response.json(
      { status: 'error', message: 'Database connectivity issue' },
      { status: 500 }
    );
  }
}

export default createController(routes.health, { actions: { index } });
