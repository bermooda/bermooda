// GET /health — database check for deployments, behind X-Health-Token

import { redirect } from 'remix/response/redirect';
import { createController } from 'remix/router';

import prisma from '#/libs/prisma.server';

import { routes } from '#/routes';

async function index({ request }) {
  // Only allow requests that present the configured health token
  const token = request.headers.get('X-Health-Token');
  if (token !== process.env.HEALTH_TOKEN) {
    return redirect('/404');
  }

  try {
    // Check database connectivity
    await prisma.user.count();
    return Response.json(
      { status: 'ok', database: 'connected' },
      { status: 200 }
    );
  } catch (error) {
    console.error('Healthcheck FAILED:', error);
    return Response.json(
      {
        status: 'error',
        message: 'Database connectivity issue',
        error: error.message,
      },
      { status: 500 }
    );
  }
}

export default createController(routes.health, { actions: { index } });
