import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { clearAllMocks, fn, mockModule } from '#/test/helpers/mock.js';

await mockModule('#/core/settings/index.server.js', {
  getEnabledLocales: fn().mockResolvedValue(['en', 'es']),
});
await mockModule('#/core/i18n/index.server.js', {
  appendLocaleCookie: fn((headers, locale) =>
    headers.append('Set-Cookie', `locale=${locale}; Path=/`)
  ),
});
await mockModule('#/core/storefront/page-context.server.js', {
  parseReturnTo: (formData, fallback = '/') => {
    const returnTo = formData.get('returnTo')?.toString();
    if (!returnTo || !returnTo.startsWith('/') || returnTo.startsWith('//')) {
      return fallback;
    }
    return returnTo;
  },
});

const { appendLocaleCookie } = await import('#/core/i18n/index.server.js');
const { fetchApp } = await import('#/test/helpers/router.js');

/** @param {Record<string, string>} fields */
function postForm(fields) {
  const body = new FormData();
  for (const [name, value] of Object.entries(fields)) body.set(name, value);
  return fetchApp('/api/set-locale', { method: 'POST', body });
}

describe('POST /api/set-locale', () => {
  beforeEach(() => {
    clearAllMocks();
  });

  it('set-locale sets cookie for enabled locale', async () => {
    const response = await postForm({ locale: 'es', returnTo: '/cart' });

    expect(response.status).toBe(302);
    expect(response.headers.get('Location')).toBe('/cart');
    expect(response.headers.get('Set-Cookie')).toBe('locale=es; Path=/');
  });

  it('set-locale ignores invalid locale but still redirects', async () => {
    const response = await postForm({ locale: 'xx', returnTo: '/' });

    expect(response.status).toBe(302);
    expect(response.headers.get('Set-Cookie')).toBeNull();
    expect(appendLocaleCookie).not.toHaveBeenCalled();
  });

  it('set-locale accepts admin UI locales the storefront does not enable', async () => {
    const response = await postForm({
      locale: 'de',
      returnTo: '/admin/settings',
    });

    expect(response.headers.get('Location')).toBe('/admin/settings');
    expect(response.headers.get('Set-Cookie')).toBe('locale=de; Path=/');
  });
});

describe('GET /api/set-locale', () => {
  it('redirects home', async () => {
    const response = await fetchApp('/api/set-locale');

    expect(response.status).toBe(302);
    expect(response.headers.get('Location')).toBe('/');
  });
});
