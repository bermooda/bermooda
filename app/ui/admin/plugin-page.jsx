// app/ui/admin/plugin-page.jsx
// /admin/plugins/:pluginId/* (port of app/routes/admin/plugins/$pluginId.jsx,
// same markup and classes): a plugin's admin page. Its route `Component`
// (`remix/component`) renders here with `{ loaderData, actionData, params }`,
// so its islands work; on the root path, a plugin with settings shows its
// manifest-driven settings form above it.

import { Breadcrumbs } from '#/ui/admin/breadcrumbs.jsx';
import { PageHeader } from '#/ui/admin/page-header.jsx';
import { ErrorAlert, SuccessAlert } from '#/ui/admin/public/alert.jsx';
import { FormSection } from '#/ui/admin/public/form-section.jsx';
import { getT } from '#/ui/app-context.jsx';
import { Field, Input, Select } from '#/ui/public/form.jsx';
import { PendingButton } from '#/ui/public/pending-button.jsx';

/**
 * @typedef {{
 *   key: string,
 *   label?: string,
 *   type: 'text' | 'select' | 'toggle' | 'password',
 *   default?: unknown,
 *   options?: Array<string | { value: string, label: string }>,
 * }} PluginSettingField
 */

/**
 * @typedef {{
 *   id: string,
 *   title: string,
 *   version: string,
 *   settings?: PluginSettingField[],
 * }} PluginManifest
 */

/**
 * Error / empty chrome for plugin host states (not found, no admin pages).
 *
 * @param {import('remix/component').Handle<{ title: string, subtitle: string }>} handle
 */
function PluginHostChrome(handle) {
  return () => {
    const t = getT(handle);
    const { title, subtitle } = handle.props;

    return (
      <div className="mx-auto max-w-5xl">
        <PageHeader
          breadcrumbs={
            <Breadcrumbs
              items={[
                {
                  label: t('admin.plugins.index.title'),
                  href: '/admin/plugins',
                },
                { label: title },
              ]}
            />
          }
          title={title}
          subtitle={subtitle}
        />
      </div>
    );
  };
}

/**
 * A single setting field, by its type.
 *
 * @param {import('remix/component').Handle<{ setting: PluginSettingField, value: any }>} handle
 */
function SettingField(handle) {
  return () => {
    const t = getT(handle);
    const { setting, value } = handle.props;
    const { key, label, type, options } = setting;
    const id = `setting-${key}`;

    if (type === 'text') {
      return (
        <Field label={label ?? key} htmlFor={id}>
          <Input id={id} type="text" name={key} defaultValue={value ?? ''} />
        </Field>
      );
    }

    if (type === 'password') {
      const configured = value === '••••••••';
      return (
        <Field label={label ?? key} htmlFor={id}>
          <Input
            id={id}
            type="password"
            name={key}
            defaultValue=""
            autoComplete="off"
            placeholder={
              configured
                ? t('admin.plugins.detail.passwordKeepPlaceholder')
                : undefined
            }
          />
        </Field>
      );
    }

    if (type === 'select') {
      return (
        <Field label={label ?? key} htmlFor={id}>
          <Select id={id} name={key} defaultValue={value ?? ''}>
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
 * Manifest-driven settings form for a plugin (product-editor layout).
 *
 * @param {import('remix/component').Handle<{
 *   manifest: PluginManifest,
 *   values: Record<string, unknown>,
 *   actionData?: { intent?: string, error?: string, savedSettings?: string },
 * }>} handle
 */
function PluginSettingsForm(handle) {
  return () => {
    const t = getT(handle);
    const { manifest, values, actionData } = handle.props;
    if (!manifest.settings?.length) return null;

    const saved = actionData?.savedSettings === manifest.id;

    return (
      <>
        <SuccessAlert
          message={saved ? t('admin.plugins.detail.settingsSaved') : null}
        />
        <ErrorAlert
          message={
            actionData?.intent === 'save-settings' && !saved
              ? actionData?.error
              : null
          }
        />

        <form method="post" id="plugin-settings-form">
          <input type="hidden" name="intent" value="save-settings" />
          <input type="hidden" name="pluginId" value={manifest.id} />

          <div className="space-y-12">
            <FormSection
              title={t('admin.plugins.detail.settingsTitle')}
              description={t('admin.plugins.detail.settingsDescription')}
              last
            >
              <div className="max-w-2xl space-y-4">
                {manifest.settings.map((setting) => (
                  <SettingField
                    key={setting.key}
                    setting={setting}
                    value={values[setting.key] ?? setting.default ?? ''}
                  />
                ))}
              </div>
            </FormSection>
          </div>
        </form>

        <div className="mt-6 mb-6 flex items-center justify-between gap-x-6">
          <span />
          <div className="flex items-center gap-x-6">
            <a
              href="/admin/plugins"
              className="text-text text-sm/6 font-semibold transition-colors hover:opacity-80"
            >
              {t('admin.plugins.detail.cancel')}
            </a>
            <PendingButton form="plugin-settings-form">
              {t('admin.plugins.detail.saveSettings')}
            </PendingButton>
          </div>
        </div>
      </>
    );
  };
}

/**
 * @typedef {object} PluginPageData
 * @property {'ok' | 'not-found' | 'no-admin-routes' | 'no-match'} status
 * @property {string} pluginId the slug from the URL
 * @property {PluginManifest} [manifest]
 * @property {string} [splatPath]
 * @property {Record<string, unknown>} [pluginSettings] root path only
 * @property {Function | null} [Component] the route's component, left out
 *   when it throws or renders nothing
 * @property {boolean} [hasPage] the route has a component (React rendered
 *   an empty `<div>` for one that rendered nothing)
 * @property {Record<string, unknown>} [props] its props: `loaderData`,
 *   `actionData`, `params`
 * @property {{ intent?: string, error?: string, savedSettings?: string }} [actionData]
 */

/**
 * @param {import('remix/component').Handle<PluginPageData>} handle
 */
export function AdminPluginPage(handle) {
  return () => {
    const t = getT(handle);
    const data = handle.props;

    if (data.status === 'not-found') {
      return (
        <PluginHostChrome
          title={t('admin.plugins.detail.notFoundTitle')}
          subtitle={t('admin.plugins.detail.notFoundDescription', {
            id: data.pluginId,
          })}
        />
      );
    }

    if (data.status === 'no-admin-routes') {
      return (
        <PluginHostChrome
          title={data.manifest.title}
          subtitle={t('admin.plugins.detail.noAdminPages')}
        />
      );
    }

    if (data.status === 'no-match') {
      return (
        <PluginHostChrome
          title={data.manifest.title}
          subtitle={t('admin.plugins.detail.noAdminPagesForPath')}
        />
      );
    }

    const { manifest, Component } = data;
    const isRoot = data.splatPath === '';
    const hasSettings = Boolean(manifest.settings?.length);

    return (
      <div className="mx-auto max-w-5xl">
        <PageHeader
          sticky
          breadcrumbs={
            <Breadcrumbs
              items={[
                {
                  label: t('admin.plugins.index.title'),
                  href: '/admin/plugins',
                },
                { label: manifest.title },
              ]}
            />
          }
          title={manifest.title}
          subtitle={`v${manifest.version} · ${manifest.id}`}
        />

        {isRoot && hasSettings ? (
          <PluginSettingsForm
            manifest={manifest}
            values={data.pluginSettings ?? {}}
            actionData={data.actionData}
          />
        ) : null}

        {data.hasPage ? (
          <div>{Component ? <Component {...data.props} /> : null}</div>
        ) : null}

        {!data.hasPage && !(isRoot && hasSettings) ? (
          <p className="text-text-muted text-sm">
            {t('admin.plugins.detail.noAdminPagesForPath')}
          </p>
        ) : null}
      </div>
    );
  };
}
