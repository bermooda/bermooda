import { beforeEach, describe, expect, it, vi } from 'vitest';

const { prisma } = vi.hoisted(() => ({
  prisma: { user: { count: vi.fn() } },
}));

vi.mock('#/libs/prisma.server', () => ({ default: prisma }));

import { fetchApp } from '#/test/helpers/router';

const TOKEN = 'health-secret';

beforeEach(() => {
  vi.stubEnv('HEALTH_TOKEN', TOKEN);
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

  it('answers 500 when the database is unreachable', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    prisma.user.count.mockRejectedValue(new Error('SQLITE_CANTOPEN'));

    const response = await fetchApp('/health', {
      headers: { 'X-Health-Token': TOKEN },
    });

    expect(response.status).toBe(500);
    await expect(response.json()).resolves.toMatchObject({ status: 'error' });
  });

  it('answers other methods like React Router did (no action: 405)', async () => {
    const response = await fetchApp('/health', { method: 'POST' });

    expect(response.status).toBe(405);
    expect(response.headers.get('Allow')).toBeNull();
    await expect(response.json()).resolves.toEqual({
      message: 'Unexpected Server Error',
    });
  });
});
