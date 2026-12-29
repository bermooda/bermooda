import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { expectCalledWith, match } from '#/test/helpers/expect.js';
import { clearAllMocks, fn, mockModule } from '#/test/helpers/mock.js';

const api = {
  getSession: fn(),
  enableTwoFactor: fn(),
  disableTwoFactor: fn(),
};
const emailReady = { value: true };

await mockModule('#/core/auth/email-ready.server.js', {
  isAdminEmailReady: () => emailReady.value,
});
await mockModule(
  '#/libs/rate-limit.server.js',
  {
    rateLimitMiddleware: () => (_context, next) => next(),
  },
  { actual: true }
);
await mockModule(
  '#/libs/auth/admin/index.server.js',
  await (async (importOriginal) => {
    const original = await importOriginal();
    const { redirect } = await import('remix/response/redirect');
    return {
      ...original,
      adminAuth: { api },
      // The real one, with the session from the mock.
      adminAuthMiddleware: async (context, next) => {
        const session = await api.getSession();
        if (!session?.user) return redirect('/admin/login', 302);
        context.set(original.adminAuthContext, {
          ...session.user,
          twoFactorEnabled: Boolean(session.user.twoFactorEnabled),
        });
        return next();
      },
    };
  })(() => import('#/libs/auth/admin/index.server.js'))
);
await mockModule(
  '#/core/i18n/index.server.js',
  {
    getAdminRequestLocale: fn(async () => 'en'),
    loadMessages: fn(async () => {
      const { readFile } = await import('node:fs/promises');
      const url = new URL('../../core/i18n/messages/en.json', import.meta.url);
      return JSON.parse(await readFile(url, 'utf8'));
    }),
  },
  { actual: true }
);

const { fetchApp } = await import('#/test/helpers/router.js');

const ADMIN = {
  id: 'u1',
  name: 'Ada Lovelace',
  email: 'ada@example.com',
  role: 'admin',
};

/** @param {Record<string, string>} fields */
function postSecurity(fields) {
  const body = new FormData();
  for (const [name, value] of Object.entries(fields)) body.set(name, value);
  return fetchApp('/admin/security', { method: 'POST', body });
}

beforeEach(() => {
  clearAllMocks();
  emailReady.value = true;
  api.getSession.mockResolvedValue({ user: ADMIN });
});

describe('admin shell', () => {
  it('sends visitors without a session to sign-in', async () => {
    api.getSession.mockResolvedValue(null);
    const response = await fetchApp('/admin/security');
    expect(response.status).toBe(302);
    expect(response.headers.get('Location')).toBe('/admin/login');
  });

  it('renders the sidebar, user menu and command palette around the page', async () => {
    const html = await (await fetchApp('/admin/security')).text();
    expect(html).toContain('<html lang="en" class="');
    expect(html).toContain('h-full');
    expect(html).toContain('Ada'); // first name in the user menu
    expect(html).toContain('ada@example.com');
    expect(html).toContain('Open command palette (Ctrl+K)');
    // The logo links to the dashboard, which Remix serves: no document load
    // (links to React pages get one, see overview-pages.test.js).
    expect(html).toMatch(/<a[^>]*href="\/admin\/dashboard"/);
    expect(html).not.toMatch(
      /<a[^>]*href="\/admin\/dashboard"[^>]*data-rmx-document/
    );
  });

  it('shows ⌘K on Apple platforms', async () => {
    const html = await (
      await fetchApp('/admin/security', {
        headers: { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X)' },
      })
    ).text();
    expect(html).toContain('Open command palette (⌘K)');
  });
});

describe('/admin/security', () => {
  it('shows the two-factor status without the banner', async () => {
    const html = await (await fetchApp('/admin/security')).text();
    expect(html).toContain('name="intent" value="enable"');
    expect(html).not.toContain('bg-warn/10');
  });

  it('asks for the password', async () => {
    const response = await postSecurity({ intent: 'enable', password: '' });
    expect(response.status).toBe(400);
    expect(await response.text()).toContain('Enter your password');
    expect(api.enableTwoFactor).not.toHaveBeenCalled();
  });

  it('refuses to enable without email delivery', async () => {
    emailReady.value = false;
    const response = await postSecurity({ intent: 'enable', password: 'pw' });
    expect(response.status).toBe(400);
    expect(api.enableTwoFactor).not.toHaveBeenCalled();
  });

  it('enables two-factor, shows the backup codes and passes the cookie on', async () => {
    const authResponse = Response.json({ backupCodes: ['aaa-111', 'bbb-222'] });
    authResponse.headers.append('Set-Cookie', 'bermooda_admin_session=new');
    api.enableTwoFactor.mockResolvedValue(authResponse);

    const response = await postSecurity({ intent: 'enable', password: 'pw' });
    const html = await response.text();
    expect(response.status).toBe(200);
    expect(response.headers.get('Set-Cookie')).toContain('session=new');
    expect(html).toContain('aaa-111');
    expect(html).toContain('name="intent" value="disable"');
    expectCalledWith(
      api.enableTwoFactor,
      match.objectContaining({ body: { password: 'pw' }, asResponse: true })
    );
  });

  it('shows Better Auth errors', async () => {
    api.disableTwoFactor.mockResolvedValue(
      Response.json({ message: 'Invalid password' }, { status: 400 })
    );
    const response = await postSecurity({ intent: 'disable', password: 'x' });
    expect(response.status).toBe(400);
    expect(await response.text()).toContain('Invalid password');
  });
});
