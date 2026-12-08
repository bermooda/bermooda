// app/ui/admin/themes-page.jsx
// /admin/themes (port of app/routes/admin/themes/index.jsx, same markup and
// classes): the registered themes with "Activate", the installed themes
// discovery skipped, and the active theme's manifest-driven settings.

import { Card } from '#/ui/admin/card.jsx';
import { EmptyState } from '#/ui/admin/empty-state.jsx';
import { PageHeader } from '#/ui/admin/page-header.jsx';
import { ErrorAlert, SuccessAlert } from '#/ui/admin/public/alert.jsx';
import { Badge } from '#/ui/admin/public/badge.jsx';
import { getT } from '#/ui/app-context.jsx';
import { Button } from '#/ui/public/button.jsx';
import { Field, Input, Select } from '#/ui/public/form.jsx';
import { ArrowTopRightOnSquareIcon } from '#/ui/public/icons/outline-24.js';
import { PendingButton } from '#/ui/public/pending-button.jsx';

/**
 * @typedef {{
 *   key: string,
 *   label?: string,
 *   type: string,
 *   default?: unknown,
 *   options?: Array<string | { value: string, label: string }>,
 * }} SettingDefinition
 */

/**
 * @typedef {{
 *   id: string,
 *   title: string,
 *   version: string,
 *   description?: string,
 *   settings?: SettingDefinition[],
 * }} ThemeManifest
 */

/**
 * A single theme card.
 *
 * @param {import('remix/component').Handle<{ manifest: ThemeManifest, isActive: boolean }>} handle
 */
function ThemeCard(handle) {
  return () => {
    const t = getT(handle);
    const { manifest, isActive } = handle.props;

    return (
      <Card
        padded={false}
        className={isActive ? 'border-accent bg-accent/5 p-5' : 'p-5'}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h3 className="text-text truncate text-sm font-semibold">
                {manifest.title}
              </h3>
              {isActive && (
                <Badge tone="success">
                  {t('admin.themes.index.activeBadge')}
                </Badge>
              )}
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

          {!isActive && (
            <form method="post" className="flex-shrink-0">
              <input type="hidden" name="intent" value="activate" />
              <input type="hidden" name="themeId" value={manifest.id} />
              <Button type="submit" variant="secondary">
                {t('admin.themes.index.activate')}
              </Button>
            </form>
          )}
        </div>
      </Card>
    );
  };
}

/**
 * A single setting field, by its type.
 *
 * @param {import('remix/component').Handle<{ setting: SettingDefinition, value: any }>} handle
 */
function SettingField(handle) {
  return () => {
    const { setting, value } = handle.props;
    const { key, label, type, options } = setting;
    const id = `setting-${key}`;

    if (type === 'text') {
      return (
        <Field label={label ?? key} htmlFor={id}>
          <Input id={id} type="text" name={key} defaultValue={value} />
        </Field>
      );
    }

    if (type === 'select') {
      return (
        <Field label={label ?? key} htmlFor={id}>
          <Select id={id} name={key} defaultValue={value}>
            {(options ?? []).map((opt) => {
              const optValue = typeof opt === 'object' ? opt.value : opt;
              const optLabel = typeof opt === 'object' ? opt.label : opt;
              return (
                <option key={optValue} value={optValue}>
                  {optLabel}
                </option>
              );
            })}
          </Select>
        </Field>
      );
    }

    if (type === 'toggle') {
      return (
        <label className="flex cursor-pointer items-center gap-3">
          <div className="relative">
            <input
              id={id}
              type="checkbox"
              name={key}
              defaultChecked={value === true || value === 'true'}
              className="peer sr-only"
            />
            <div className="bg-surface-2 peer-checked:bg-accent h-5 w-9 rounded-full" />
            <div className="bg-bg absolute top-0.5 left-0.5 h-4 w-4 rounded-full transition peer-checked:translate-x-4" />
          </div>
          <span className="text-text text-sm font-medium">{label ?? key}</span>
        </label>
      );
    }

    return null;
  };
}

/**
 * Manifest-driven settings form for the active theme.
 *
 * @param {import('remix/component').Handle<{
 *   manifest: ThemeManifest,
 *   values: Record<string, unknown>,
 *   actionData?: { error?: string, savedSettings?: boolean },
 * }>} handle
 */
function ThemeSettingsForm(handle) {
  return () => {
    const t = getT(handle);
    const { manifest, values, actionData } = handle.props;
    if (!manifest.settings?.length) return null;

    return (
      <Card padded={false}>
        <div className="border-border border-b px-5 py-4">
          <h2 className="text-text text-base font-semibold">
            {t('admin.themes.index.settingsTitle')}
          </h2>
          <p className="text-text-muted mt-0.5 text-sm">
            {t('admin.themes.index.settingsDescription', {
              title: manifest.title,
            })}
          </p>
        </div>

        <form method="post" className="divide-border divide-y">
          <input type="hidden" name="intent" value="save-settings" />
          <input type="hidden" name="themeId" value={manifest.id} />

          <div className="space-y-5 px-5 py-5">
            {manifest.settings.map((setting) => (
              <SettingField
                key={setting.key}
                setting={setting}
                value={values[setting.key] ?? setting.default ?? ''}
              />
            ))}
          </div>

          <div className="flex items-center justify-between gap-3 px-5 py-4">
            {/* The alert follows the fields, so it can replace the spacer. */}
            {actionData?.savedSettings ? (
              <SuccessAlert message={t('admin.themes.index.settingsSaved')} />
            ) : actionData?.error ? (
              <ErrorAlert message={actionData.error} />
            ) : (
              <span />
            )}

            <PendingButton>
              {t('admin.themes.index.saveSettings')}
            </PendingButton>
          </div>
        </form>
      </Card>
    );
  };
}

const SKIPPED_REASON_KEYS = {
  incompatible: 'admin.themes.index.skippedIncompatible',
  contract: 'admin.themes.index.skippedContract',
  malformed: 'admin.themes.index.skippedMalformed',
};

/**
 * Installed themes that discovery skipped, and why: an incompatible
 * `bermooda.engine` or a malformed package.
 *
 * @param {import('remix/component').Handle<{
 *   themes: import('#/core/themes/index.server.js').SkippedTheme[],
 * }>} handle
 */
function SkippedThemesNotice(handle) {
  return () => {
    const t = getT(handle);

    return (
      <div
        role="status"
        className="border-warn/40 bg-warn/10 text-warn rounded-lg border px-4 py-3 text-sm"
      >
        <p className="font-semibold">{t('admin.themes.index.skippedTitle')}</p>
        <ul className="mt-1.5 list-disc space-y-1.5 pl-5">
          {handle.props.themes.map((theme) => (
            <li key={theme.folder}>
              {t(
                SKIPPED_REASON_KEYS[theme.reason] ??
                  'admin.themes.index.skippedMalformed',
                { title: theme.title ?? theme.folder, folder: theme.folder }
              )}
              <span className="mt-0.5 block font-mono text-xs">
                {theme.message}
              </span>
            </li>
          ))}
        </ul>
        <p className="mt-2">{t('admin.themes.index.skippedHint')}</p>
      </div>
    );
  };
}

/**
 * @param {import('remix/component').Handle<{
 *   themes: ThemeManifest[],
 *   skippedThemes: import('#/core/themes/index.server.js').SkippedTheme[],
 *   activeThemeId: string | null,
 *   activeTheme: ThemeManifest | null,
 *   themeSettings: Record<string, unknown>,
 *   actionData?: { error?: string, savedSettings?: boolean },
 * }>} handle
 */
export function AdminThemesPage(handle) {
  return () => {
    const t = getT(handle);
    const {
      themes,
      skippedThemes,
      activeThemeId,
      activeTheme,
      themeSettings,
      actionData,
    } = handle.props;

    return (
      <div className="space-y-8">
        <PageHeader
          title={t('admin.themes.index.title')}
          subtitle={t('admin.themes.index.subtitle')}
          actions={
            <a
              href="/"
              target="_blank"
              rel="noopener noreferrer"
              className="border-border bg-surface text-text hover:bg-surface-2 inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-sm font-semibold shadow-sm transition"
            >
              {t('admin.themes.index.previewStorefront')}
              <ArrowTopRightOnSquareIcon className="h-3.5 w-3.5" />
            </a>
          }
        />

        {activeThemeId && !activeTheme && (
          <div className="border-warn/40 bg-warn/10 text-warn rounded-lg border px-4 py-3 text-sm">
            {t('admin.themes.index.missingTheme', { id: activeThemeId })}
          </div>
        )}

        {skippedThemes.length > 0 && (
          <SkippedThemesNotice themes={skippedThemes} />
        )}

        <div>
          <h2 className="text-text mb-3 text-base font-semibold">
            {t('admin.themes.index.registeredHeading')}
          </h2>

          {themes.length === 0 ? (
            <EmptyState
              title={t('admin.themes.index.emptyTitle')}
              description={t('admin.themes.index.emptyDescription')}
            />
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {themes.map((manifest) => (
                <ThemeCard
                  key={manifest.id}
                  manifest={manifest}
                  isActive={manifest.id === activeThemeId}
                />
              ))}
            </div>
          )}
        </div>

        {activeTheme?.settings?.length > 0 && (
          <ThemeSettingsForm
            manifest={activeTheme}
            values={themeSettings}
            actionData={actionData}
          />
        )}
      </div>
    );
  };
}
