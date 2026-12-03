// Spike C — admin shell + dashboard rendered by remix/component from the same
// data and class strings as the React admin, for pixel comparison.
//
//   npx tailwindcss -i spikes/remix-v3/admin-shell/admin.css -o build/spike/admin.css --minify
//   node --env-file=.env --import ./spikes/remix-v3/runtime/register.mjs \
//        spikes/remix-v3/admin-shell/server.jsx
import * as http from 'node:http';
import path from 'node:path';

import { createAssetServer } from 'remix/assets';
import { ImportMap } from 'remix/component/server';
import { compression } from 'remix/middleware/compression';
import { render } from 'remix/middleware/render';
import { staticFiles } from 'remix/middleware/static';
import { createRequestListener } from 'remix/node-fetch-server';
import { createRouter } from 'remix/router';
import { get, route } from 'remix/routes';

import { getThemeFromRequest } from '#/utils/theme.server';
import { authenticate } from '#/libs/auth/admin/index.server';
import { registerBuiltins, whenReady } from '#/core/bootstrap/index.server';
import { formatPrice } from '#/core/currency/format';
import { translate } from '#/core/i18n';
import { getAdminRequestLocale, loadMessages } from '#/core/i18n/index.server';
import { loadAdminDashboardData } from '#/core/reporting/index.server';
import {
  DEFAULT_CURRENCY,
  SETTING_KEYS,
  get as getSetting,
} from '#/core/settings/index.server';
import { NAV_GROUPS } from '#/components/admin/nav-config';

import { Icon, NAV_ICON_NAMES } from './public/icons';
import { MobileSidebar, OpenSidebarButton } from './public/mobile-sidebar';
import { SidebarContent } from './public/sidebar-content';

registerBuiltins();
await whenReady();

const ROOT = path.resolve(import.meta.dirname, '../../..');
const PROD = process.env.SPIKE_PROD === '1';
const assets = createAssetServer({
  rootDir: ROOT,
  // `/assets` is taken by public/assets/images (logo etc.) — a real conflict
  // the migration has to settle (rename one of them).
  basePath: '/_assets',
  mounts: { app: 'app', npm: 'node_modules', spikes: 'spikes' },
  allowFiles: [
    'spikes/remix-v3/admin-shell/public/**',
    'app/core/currency/format.js',
  ],
  allowPackages: ['remix', '@remix-run/ui'],
  watch: !PROD,
  fingerprint: PROD,
  minify: PROD,
});
const entry = await assets.getScriptEntry(
  'spikes/remix-v3/admin-shell/public/entry.js'
);

// --- shared pieces (server-only components) --------------------------------

function cx(...parts) {
  return parts.filter(Boolean).join(' ');
}

function Document(handle) {
  return () => {
    const { lang, dark, title, description, children } = handle.props;
    return (
      <html
        lang={lang}
        className={cx(
          'dark:bg-dark-950 dark:text-dark-300 text-zinc-950 antialiased md:bg-zinc-100',
          'h-full',
          dark && 'dark'
        )}
      >
        <head>
          <meta charSet="utf-8" />
          <meta name="viewport" content="width=device-width, initial-scale=1" />
          <title>{title}</title>
          <meta name="description" content={description} />
          <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
          <link rel="preconnect" href="https://fonts.googleapis.com" />
          <link
            rel="preconnect"
            href="https://fonts.gstatic.com"
            crossOrigin="anonymous"
          />
          <link
            rel="stylesheet"
            href="https://fonts.googleapis.com/css2?family=Inter:ital,opsz,wght@0,14..32,100..900;1,14..32,100..900&display=swap"
          />
          <link rel="stylesheet" href="/admin.css" />
          <ImportMap value={entry.importMap} />
          {entry.preloads.map((href) => (
            <link key={href} rel="modulepreload" href={href} />
          ))}
          <script type="module" src={entry.href} />
        </head>
        <body className="h-full">{children}</body>
      </html>
    );
  };
}

function Stat(handle) {
  return () => {
    const { label, value, icon } = handle.props;
    return (
      <div
        className={cx(
          'border-border bg-surface rounded-xl border px-4 py-3 shadow-xs',
          ''
        )}
      >
        <p className="text-text-muted flex items-center gap-1.5 text-xs font-medium tracking-wide uppercase">
          <Icon name={icon} className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="truncate">{label}</span>
        </p>
        <p className="text-text mt-1 text-2xl font-semibold tracking-tight tabular-nums">
          {value}
        </p>
      </div>
    );
  };
}

const TONES = {
  neutral: 'bg-surface-2 text-text-muted',
  success: 'bg-success/15 text-success dark:bg-success/20',
  warn: 'bg-warn/15 text-warn dark:bg-warn/20',
  danger: 'bg-danger/15 text-danger dark:bg-danger/20',
  accent: 'bg-accent/15 text-accent dark:bg-accent/20',
};
const ORDER_STATUS_TONES = {
  pending: 'warn',
  pending_payment: 'warn',
  paid: 'accent',
  fulfilled: 'success',
  cancelled: 'danger',
  refunded: 'neutral',
};

function AdminLayout(handle) {
  return () => {
    const { t, pathname, user, dark, children } = handle.props;
    const islandProps = {
      pathname,
      dark,
      user: { name: user.name, email: user.email },
      groups: NAV_GROUPS.map((g) => ({
        key: g.label.toLowerCase().replace(/\s+/g, '-'),
        label: t(g.label),
        icon: NAV_ICON_NAMES[g.label],
        items: g.items.map((i) => ({ name: t(i.name), href: i.href })),
      })),
      labels: {
        menu: user.email,
        openCommandPalette: t('admin.chrome.openCommandPalette', {
          shortcut: 'Ctrl+K',
        }),
        closeSidebar: t('admin.chrome.closeSidebar'),
        lightMode: t('admin.chrome.lightMode'),
        darkMode: t('admin.chrome.darkMode'),
        viewStorefront: t('admin.chrome.viewStorefront'),
        security: t('admin.chrome.security'),
        logout: t('admin.chrome.logout'),
      },
    };
    return (
      <div className="bg-bg text-text flex min-h-full">
        <div className="bg-surface fixed hidden h-full w-64 flex-col md:flex">
          <SidebarContent {...islandProps} />
        </div>
        <MobileSidebar {...islandProps} />
        <div className="flex min-w-0 flex-1 flex-col md:ml-64">
          <main className="flex-1">
            <div className="mx-auto w-full max-w-7xl p-4 md:p-6">
              <div className="relative mb-2 flex items-center justify-between md:hidden">
                <OpenSidebarButton label={t('admin.chrome.openSidebar')} />
                <img
                  alt="bermooda"
                  src="/assets/images/logo-full.svg"
                  className="pointer-events-none h-5 w-auto"
                />
                <div className="w-10"></div>
              </div>
              {!user.twoFactorEnabled && pathname !== '/admin/security' ? (
                <div className="bg-warn/10 border-warn/30 mb-4 rounded-md border p-4">
                  <p className="text-text text-sm/6">
                    {t('admin.chrome.twoFactorBanner')}{' '}
                    <a
                      href="/admin/security"
                      className="text-accent font-semibold hover:underline"
                    >
                      {t('admin.chrome.twoFactorBannerCta')}
                    </a>
                  </p>
                </div>
              ) : null}
              {children}
            </div>
          </main>
        </div>
      </div>
    );
  };
}

function formatDate(iso) {
  return new Date(iso).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function Dashboard(handle) {
  return () => {
    const { t, locale, data } = handle.props;
    const price = (cents, currency) => formatPrice(cents, currency, locale);
    const statusLabel = (status) => {
      const key = `admin.orders.status.${status}`;
      const label = t(key);
      return label === key ? status : label;
    };
    const TH =
      'text-text border-border bg-bg/90 sticky top-0 z-10 border-b py-3.5 text-left text-sm font-semibold backdrop-blur backdrop-filter';
    const TD =
      'text-text-muted border-border border-b px-3 py-4 text-sm whitespace-nowrap';
    return (
      <div className="space-y-8">
        <div className={cx('mb-8', '')}>
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <h1 className="text-text truncate text-2xl font-semibold tracking-tight">
                {t('admin.dashboard.title')}
              </h1>
              <p className="text-text-muted mt-1.5 text-sm leading-relaxed">
                {t('admin.dashboard.subtitle')}
              </p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Stat
            icon="ShoppingBagIcon"
            label={t('admin.dashboard.stat.totalOrders')}
            value={data.totalOrders.toLocaleString('en')}
          />
          <Stat
            icon="BanknotesIcon"
            label={t('admin.dashboard.stat.totalRevenue')}
            value={price(data.totalRevenueCents, data.shopCurrency)}
          />
          <Stat
            icon="ArchiveBoxXMarkIcon"
            label={t('admin.dashboard.stat.abandonedCheckouts')}
            value={data.abandonedCheckouts.toLocaleString('en')}
          />
          <Stat
            icon="ExclamationTriangleIcon"
            label={t('admin.dashboard.stat.lowStockItems')}
            value={data.lowStockCount.toLocaleString('en')}
          />
        </div>

        <div>
          <div className="mb-4 flex items-center justify-between gap-3">
            <h2 className="text-text text-base font-semibold">
              {t('admin.dashboard.recentOrders')}
            </h2>
            <a
              href="/admin/orders"
              className="text-accent hover:text-accent-hover text-sm font-medium"
            >
              {t('admin.dashboard.viewAllOrders')}
            </a>
          </div>
          <div
            className={cx('relative flow-root max-sm:overflow-x-auto', 'mt-2')}
          >
            <div className="inline-block min-w-full align-middle">
              <table className="min-w-full border-separate border-spacing-0">
                <thead>
                  <tr>
                    <th
                      scope="col"
                      className={cx(TH, 'py-3.5 pr-3 pl-1 sm:pl-0')}
                    >
                      {t('admin.dashboard.col.order')}
                    </th>
                    <th
                      scope="col"
                      className={cx(TH, 'hidden px-3 py-3.5 sm:table-cell')}
                    >
                      {t('admin.dashboard.col.customer')}
                    </th>
                    <th scope="col" className={cx(TH, 'px-3 py-3.5')}>
                      {t('admin.dashboard.col.status')}
                    </th>
                    <th
                      scope="col"
                      className={cx(TH, 'px-3 py-3.5 text-right')}
                    >
                      {t('admin.dashboard.col.total')}
                    </th>
                    <th
                      scope="col"
                      className={cx(TH, 'hidden px-3 py-3.5 md:table-cell')}
                    >
                      {t('admin.dashboard.col.date')}
                    </th>
                    <th
                      scope="col"
                      className={cx(TH, 'py-3.5 pr-1 pl-3 sm:pr-0')}
                    >
                      <span className="sr-only">
                        {t('admin.dashboard.col.view')}
                      </span>
                    </th>
                  </tr>
                </thead>
                <tbody className="[&>tr:hover]:bg-surface-2/50">
                  {data.recentOrders.map((order) => {
                    const customerLabel = order.customer?.email ?? order.email;
                    const href = `/admin/orders/${order.id}`;
                    return (
                      <tr
                        key={order.id}
                        role="link"
                        tabIndex={0}
                        data-href={href}
                        className={cx(
                          'hover:bg-surface-2/60 transition-colors',
                          'group cursor-pointer'
                        )}
                      >
                        <td
                          className={cx(
                            TD,
                            'text-text py-4 pr-3 pl-1 font-medium whitespace-normal sm:pl-0'
                          )}
                        >
                          <span className="block min-w-0">
                            <span className="group-hover:text-accent block truncate font-mono font-medium transition-colors">
                              {order.orderNumber}
                            </span>
                            <span className="text-text-muted mt-0.5 block truncate text-xs font-normal sm:hidden">
                              {customerLabel}
                            </span>
                          </span>
                        </td>
                        <td
                          className={cx(
                            TD,
                            'hidden px-3 py-4 whitespace-normal sm:table-cell'
                          )}
                        >
                          <span className="block truncate">
                            {customerLabel}
                          </span>
                        </td>
                        <td className={cx(TD, 'px-3 py-4')}>
                          <span
                            className={cx(
                              'inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium capitalize',
                              TONES[
                                ORDER_STATUS_TONES[order.status] ?? 'neutral'
                              ],
                              ''
                            )}
                          >
                            {statusLabel(order.status)}
                          </span>
                        </td>
                        <td
                          className={cx(
                            TD,
                            'px-3 py-4 text-right tabular-nums'
                          )}
                        >
                          {price(order.totalCents, order.currency)}
                        </td>
                        <td
                          className={cx(
                            TD,
                            'hidden px-3 py-4 tabular-nums md:table-cell'
                          )}
                        >
                          {formatDate(order.createdAt)}
                        </td>
                        <td
                          className={cx(
                            TD,
                            'py-4 pr-1 pl-3 text-right text-sm font-medium sm:pr-0'
                          )}
                        >
                          <a
                            href={href}
                            className="text-accent hover:text-accent-hover"
                          >
                            {t('admin.dashboard.view')}
                            <span className="sr-only">
                              , {order.orderNumber}
                            </span>
                          </a>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    );
  };
}

// --- routing ------------------------------------------------------------------

const routes = route({
  assets: get('/_assets/*path'),
  dashboard: get('/admin/dashboard'),
});

const router = createRouter({
  middleware: [
    compression(),
    staticFiles(path.join(ROOT, 'build/spike'), { index: false }),
    staticFiles(path.join(ROOT, 'public'), { index: false }),
    render({ assets }),
  ],
});

router.map(
  routes.assets,
  async ({ request }) =>
    (await assets.fetch(request)) ?? new Response('Not Found', { status: 404 })
);

router.map(routes.dashboard, async (context) => {
  let session;
  try {
    session = await authenticate(context.request);
  } catch (thrown) {
    if (thrown instanceof Response) return thrown; // redirect to /admin/login
    throw thrown;
  }
  const locale = await getAdminRequestLocale(context.request);
  const messages = await loadMessages(locale);
  const t = (key, params) => translate(key, params, messages);
  const [dashboard, shopCurrency] = await Promise.all([
    loadAdminDashboardData(),
    getSetting(SETTING_KEYS.DEFAULT_CURRENCY),
  ]);
  const data = { ...dashboard, shopCurrency: shopCurrency ?? DEFAULT_CURRENCY };
  const dark = getThemeFromRequest(context.request) === 'dark';
  return context.render(
    <Document
      lang={locale}
      dark={dark}
      title="Admin Dashboard"
      description="Admin dashboard overview"
    >
      <AdminLayout
        t={t}
        pathname={context.url.pathname}
        user={session.user}
        dark={dark}
      >
        <Dashboard t={t} locale={locale} data={data} />
      </AdminLayout>
    </Document>
  );
});

const port = Number(process.env.SPIKE_PORT ?? 4402);
http.createServer(createRequestListener(router.fetch)).listen(port, () => {
  console.log(`spike C on http://localhost:${port}`);
});
