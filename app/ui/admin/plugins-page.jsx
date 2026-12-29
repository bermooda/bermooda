// app/ui/admin/plugins-page.jsx
// /admin/plugins (port of app/routes/admin/plugins/index.jsx, same markup and
// classes): the plugins (email providers first) with enable/disable and a
// link to their settings, and the block order of their storefront slots.

import { Card } from '#/ui/admin/card.jsx';
import { EmptyState } from '#/ui/admin/empty-state.jsx';
import { PageHeader } from '#/ui/admin/page-header.jsx';
import { Badge } from '#/ui/admin/public/badge.jsx';
import { PanelTabs, tabPanelProps } from '#/ui/admin/public/panel-tabs.jsx';
import { PluginOrder } from '#/ui/admin/public/plugin-order.jsx';
import { sortableLabels } from '#/ui/admin/sortable-labels.js';
import { getT } from '#/ui/app-context.jsx';
import { PendingButton } from '#/ui/public/pending-button.jsx';

/**
 * @typedef {{
 *   id: string,
 *   slug: string,
 *   title: string,
 *   version: string,
 *   description?: string,
 *   settings?: unknown[],
 *   providers?: Record<string, { type?: string }>,
 *   hasAdminUi?: boolean,
 * }} PluginManifest
 */

/**
 * Whether a plugin manifest declares an email transport provider.
 *
 * @param {PluginManifest} manifest
 * @returns {boolean}
 */
function isEmailProviderPlugin(manifest) {
  const providers = manifest?.providers;
  if (!providers || typeof providers !== 'object') return false;
  return Object.values(providers).some(
    (spec) => spec && typeof spec === 'object' && spec.type === 'email'
  );
}

/**
 * A single plugin card.
 *
 * @param {import('remix/component').Handle<{
 *   manifest: PluginManifest,
 *   isEnabled: boolean,
 *   isEmailProvider?: boolean,
 * }>} handle
 */
function PluginCard(handle) {
  return () => {
    const t = getT(handle);
    const { manifest, isEnabled, isEmailProvider = false } = handle.props;
    const toggleIntent = isEnabled ? 'disable' : 'enable';
    const enableLabel = isEmailProvider
      ? t('admin.plugins.index.activate')
      : t('admin.plugins.index.enable');
    const disableLabel = isEmailProvider
      ? t('admin.plugins.index.deactivate')
      : t('admin.plugins.index.disable');
    const activeBadge = isEmailProvider
      ? t('admin.plugins.index.badge.active')
      : t('admin.plugins.index.badge.enabled');
    const showSettings =
      Boolean(manifest.settings?.length) || Boolean(manifest.hasAdminUi);

    return (
      <Card
        padded={false}
        className={`flex h-full flex-col p-5${isEnabled ? ' border-accent bg-accent/5' : ''}`}
      >
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-text truncate text-sm font-semibold">
              {manifest.title}
            </h3>
            {isEmailProvider && (
              <Badge tone="neutral">
                {t('admin.plugins.index.badge.email')}
              </Badge>
            )}
            {isEnabled && <Badge tone="success">{activeBadge}</Badge>}
          </div>
          <p className="text-text-muted mt-0.5 text-xs">
            v{manifest.version} &middot;{' '}
            <span className="font-mono">{manifest.id}</span>
          </p>
          {manifest.description && (
            <p className="text-text-muted mt-1.5 text-sm">
              {manifest.description}
            </p>
          )}
        </div>

        {/* Actions — pinned to card bottom for aligned grid rows */}
        <div className="mt-auto pt-4">
          <div className="border-border flex items-center justify-between gap-2 border-t pt-3">
            <div>
              {showSettings ? (
                <a
                  href={`/admin/plugins/${manifest.slug}`}
                  className="border-border bg-surface text-text hover:bg-surface-2 inline-flex h-9 items-center justify-center rounded-md border px-3 text-sm leading-6 font-semibold shadow-sm transition"
                >
                  {t('admin.plugins.index.settings')}
                </a>
              ) : null}
            </div>
            <form method="post">
              <input type="hidden" name="intent" value={toggleIntent} />
              <input type="hidden" name="pluginId" value={manifest.id} />
              {/* Disabled while its submission runs, as React's was. */}
              <PendingButton
                variant={isEnabled ? 'danger' : 'secondary'}
                spinner={false}
                className="h-9 min-w-[5.25rem] justify-center"
              >
                {isEnabled ? disableLabel : enableLabel}
              </PendingButton>
            </form>
          </div>
        </div>
      </Card>
    );
  };
}

/**
 * @param {import('remix/component').Handle<{
 *   plugins: PluginManifest[],
 *   enabledPlugins: string[],
 * }>} handle
 */
function PluginsTab(handle) {
  return () => {
    const t = getT(handle);
    const { plugins, enabledPlugins } = handle.props;
    const emailPlugins = plugins.filter(isEmailProviderPlugin);
    const otherPlugins = plugins.filter(
      (manifest) => !isEmailProviderPlugin(manifest)
    );

    return (
      <div className="space-y-10">
        <section>
          <h2 className="text-text mb-1 text-base font-semibold">
            {t('admin.plugins.index.emailProvidersHeading')}
          </h2>
          <p className="text-text-muted mb-3 text-sm">
            {t('admin.plugins.index.emailProvidersHelp')}
          </p>

          {emailPlugins.length === 0 ? (
            <EmptyState
              title={t('admin.plugins.index.noEmailProvidersTitle')}
              description={t('admin.plugins.index.noEmailProvidersDescription')}
            />
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {emailPlugins.map((manifest) => (
                <PluginCard
                  key={manifest.id}
                  manifest={manifest}
                  isEnabled={enabledPlugins.includes(manifest.id)}
                  isEmailProvider
                />
              ))}
            </div>
          )}
        </section>

        <section>
          <h2 className="text-text mb-3 text-base font-semibold">
            {t('admin.plugins.index.otherPluginsHeading')}
          </h2>

          {otherPlugins.length === 0 ? (
            <EmptyState
              title={t('admin.plugins.index.noOtherPluginsTitle')}
              description={t('admin.plugins.index.noOtherPluginsDescription')}
            />
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {otherPlugins.map((manifest) => (
                <PluginCard
                  key={manifest.id}
                  manifest={manifest}
                  isEnabled={enabledPlugins.includes(manifest.id)}
                />
              ))}
            </div>
          )}
        </section>
      </div>
    );
  };
}

/**
 * @param {import('remix/component').Handle<{
 *   orderedPlugins: PluginManifest[],
 *   enabledPlugins: string[],
 * }>} handle
 */
function BlockOrderTab(handle) {
  return () => {
    const t = getT(handle);
    const { orderedPlugins, enabledPlugins } = handle.props;

    return (
      <div className="space-y-4">
        <p className="text-text-muted text-sm">
          {t('admin.plugins.index.blockOrderHelp')}
        </p>

        {orderedPlugins.length === 0 ? (
          <EmptyState
            title={t('admin.plugins.index.emptyTitle')}
            description={t('admin.plugins.index.emptyDescription')}
          />
        ) : (
          <PluginOrder
            plugins={orderedPlugins.map(({ id, title }) => ({ id, title }))}
            enabledPlugins={enabledPlugins}
            labels={{
              enabled: t('admin.plugins.index.badge.enabled'),
              sortable: sortableLabels(t),
            }}
          />
        )}
      </div>
    );
  };
}

export const PLUGIN_TABS = ['plugins', 'block-order'];

/**
 * @param {import('remix/component').Handle<{
 *   plugins: PluginManifest[],
 *   orderedPlugins: PluginManifest[],
 *   enabledPlugins: string[],
 *   active: string,
 * }>} handle `active`: the tab the server shows (`block-order` after a
 *   reorder)
 */
export function AdminPluginsPage(handle) {
  return () => {
    const t = getT(handle);
    const { plugins, orderedPlugins, enabledPlugins, active } = handle.props;

    return (
      <div className="space-y-8">
        <PageHeader
          title={t('admin.plugins.index.title')}
          subtitle={t('admin.plugins.index.subtitle')}
        />

        {/* One block, so the hidden tab adds no `space-y` margin. */}
        <div>
          <PanelTabs
            tabs={[
              { name: 'plugins', label: t('admin.plugins.index.tab.plugins') },
              {
                name: 'block-order',
                label: t('admin.plugins.index.tab.blockOrder'),
              },
            ]}
            active={active}
            label={t('admin.plugins.index.title')}
            className="mb-6"
          />

          <div {...tabPanelProps('plugins', active)}>
            <PluginsTab plugins={plugins} enabledPlugins={enabledPlugins} />
          </div>
          <div {...tabPanelProps('block-order', active)}>
            <BlockOrderTab
              orderedPlugins={orderedPlugins}
              enabledPlugins={enabledPlugins}
            />
          </div>
        </div>
      </div>
    );
  };
}
