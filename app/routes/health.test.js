import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { fn, mockModule, spyOn, stubEnv } from '#/test/helpers/mock.js';

const prisma = { user: { count: fn() } };

await mockModule('#/libs/prisma.server.js', { default: prisma });

const { default: logger } = await import('#/utils/logger.server.js');
const { fetchApp } = await import('#/test/helpers/router.js');

const TOKEN = 'health-secret';

beforeEach(() => {
  stubEnv('HEALTH_TOKEN', TOKEN);
  prisma.user.count.mockResolvedValue(1);
});

describe('GET /health', () => {
  it('redirects to /404 without the health token', async () => {
    const response = await fetchApp('/health');

    expect(response.status).toBe(302);
    expect(response.headers.get('Location')).toBe('/404');
    expect(prisma.user.count).not.toHaveBeenCalled();
  });

  it('reports a connected database with the token', async () => {
    const response = await fetchApp('/health', {
      headers: { 'X-Health-Token': TOKEN },
    });

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      status: 'ok',
      database: 'connected',
    });
  });

  it('answers 500 without the error message and logs the error', async () => {
    const log = spyOn(logger, 'error').mockImplementation(() => {});
    const error = new Error('SQLITE_CANTOPEN: /srv/shop/prisma/prod.db');
    prisma.user.count.mockRejectedValue(error);

    const response = await fetchApp('/health', {
      headers: { 'X-Health-Token': TOKEN },
    });

    expect(response.status).toBe(500);
    await expect(response.json()).resolves.toEqual({
      status: 'error',
      message: 'Database connectivity issue',
    });
    expect(log).toHaveBeenCalledWith(
      { err: error },
      'Healthcheck failed: database unreachable'
    );
  });

  it('answers other methods with 405 and Allow', async () => {
    const response = await fetchApp('/health', { method: 'POST' });

    expect(response.status).toBe(405);
    expect(response.headers.get('Allow')).toBe('GET, HEAD');
  });
});
