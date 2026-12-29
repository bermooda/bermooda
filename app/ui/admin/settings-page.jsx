// app/ui/admin/settings-page.jsx
// /admin/settings and /admin/settings/users/new (ports of
// app/routes/admin/settings/index.jsx, app/components/admin/settings/* and
// app/components/admin/admin-user-editor.jsx, same markup and classes).
// Every section of the settings is rendered; `PanelTabs` shows one. Each
// section's form posts its `intent`, and the page comes back on that
// section with its result.

import { LOCALE_LABELS, LOCALE_OPTIONS } from '#/core/i18n/locales.js';
import { AVAILABLE_CURRENCIES } from '#/core/settings/defaults.js';

import { Breadcrumbs } from '#/ui/admin/breadcrumbs.jsx';
import { Card } from '#/ui/admin/card.jsx';
import { EditorActions } from '#/ui/admin/editor-actions.jsx';
import { EmptyState } from '#/ui/admin/empty-state.jsx';
import { formatShortDate } from '#/ui/admin/format.js';
import { mediaError } from '#/ui/admin/media-error.js';
import { PageHeader } from '#/ui/admin/page-header.jsx';
import { NewLink } from '#/ui/admin/primary-link.jsx';
import { ErrorAlert, SuccessAlert } from '#/ui/admin/public/alert.jsx';
import { AutoSubmitSelect } from '#/ui/admin/public/auto-submit-select.jsx';
import { Badge } from '#/ui/admin/public/badge.jsx';
import { EnabledDefaultTable } from '#/ui/admin/public/enabled-default-table.jsx';
import { FormSection } from '#/ui/admin/public/form-section.jsx';
import { PanelTabs, tabPanelProps } from '#/ui/admin/public/panel-tabs.jsx';
import { SaveButton } from '#/ui/admin/public/save-button.jsx';
import { SeoImageUploader } from '#/ui/admin/public/seo-image.jsx';
import { ShippingZones } from '#/ui/admin/public/shipping-zones.jsx';
import { Table, TBody, Td, Th, THead, Tr } from '#/ui/admin/public/table.jsx';
import { TaxFields } from '#/ui/admin/public/tax-fields.jsx';
import { Toolbar, ToolbarGroup } from '#/ui/admin/toolbar.jsx';
import { getT } from '#/ui/app-context.jsx';
import { cx } from '#/ui/public/cx.js';
import { controlClassName, Field, Input } from '#/ui/public/form.jsx';
import { UserPlusIcon, UsersIcon } from '#/ui/public/icons/outline-24.js';

/**
 * @typedef {(key: string, params?: Record<string, unknown>) => string} Translate
 * @typedef {{ ok?: boolean, intent?: string, error?: string, code?: string }} ActionData
 */

const CHECKBOX_CLASS =
  'border-border text-accent focus:ring-accent bg-surface h-4 w-4 rounded';

/** The sections of the settings, in tab order. */
export const SETTINGS_SECTIONS = /** @type {const} */ ([
  'general',
  'seo',
  'currencies',
  'locales',
  'tax',
  'shipping',
  'address-validation',
  'admin-users',
  'email-templates',
]);

/** @type {Record<(typeof SETTINGS_SECTIONS)[number], string>} */
const SECTION_LABEL_KEYS = {
  'general': 'admin.settings.index.tab.general',
  'seo': 'admin.settings.index.tab.seo',
  'currencies': 'admin.settings.index.tab.currencies',
  'locales': 'admin.settings.index.tab.locales',
  'tax': 'admin.settings.index.tab.tax',
  'shipping': 'admin.settings.index.tab.shipping',
  'address-validation': 'admin.settings.index.tab.addressValidation',
  'admin-users': 'admin.settings.index.tab.adminUsers',
  'email-templates': 'admin.settings.index.tab.emailTemplates',
};

const EMAIL_TEMPLATE_KEYS = [
  {
    key: 'order-confirmation',
    nameKey: 'admin.settings.emailTemplates.orderConfirmation.name',
    descriptionKey:
      'admin.settings.emailTemplates.orderConfirmation.description',
  },
  {
    key: 'password-reset-admin',
    nameKey: 'admin.settings.emailTemplates.passwordResetAdmin.name',
    descriptionKey:
      'admin.settings.emailTemplates.passwordResetAdmin.description',
  },
  {
    key: 'staff-invite',
    nameKey: 'admin.settings.emailTemplates.staffInvite.name',
    descriptionKey: 'admin.settings.emailTemplates.staffInvite.description',
  },
  {
    key: 'password-reset-customer',
    nameKey: 'admin.settings.emailTemplates.passwordResetCustomer.name',
    descriptionKey:
      'admin.settings.emailTemplates.passwordResetCustomer.description',
  },
  {
    key: 'customer-welcome',
    nameKey: 'admin.settings.emailTemplates.customerWelcome.name',
    descriptionKey: 'admin.settings.emailTemplates.customerWelcome.description',
  },
  {
    key: 'abandoned-cart',
    nameKey: 'admin.settings.emailTemplates.abandonedCart.name',
    descriptionKey: 'admin.settings.emailTemplates.abandonedCart.description',
  },
];

/**
 * A titled card around a section's form.
 *
 * @param {import('remix/component').Handle<{
 *   title: string,
 *   children?: import('remix/component').RemixNode,
 * }>} handle
 */
function SectionCard(handle) {
  return () => (
    <Card padded={false}>
      <div className="border-border border-b px-4 py-4 sm:px-6">
        <h2 className="text-text text-base font-semibold">
          {handle.props.title}
        </h2>
      </div>
      <div className="p-4 sm:p-6">{handle.props.children}</div>
    </Card>
  );
}

/**
 * @param {import('remix/component').Handle<{
 *   htmlFor?: string,
 *   children?: import('remix/component').RemixNode,
 * }>} handle
 */
function FieldLabel(handle) {
  return () => (
    <label
      htmlFor={handle.props.htmlFor}
      className="text-text mb-1 block text-sm font-medium"
    >
      {handle.props.children}
    </label>
  );
}

/**
 * The save button of the section that posts `intent`, with the result of
 * its last post.
 *
 * @param {Translate} t
 * @param {ActionData | undefined} actionData
 * @param {string} intent
 */
function saveButton(t, actionData, intent) {
  const mine = actionData?.intent === intent;
  return (
    <SaveButton
      label={t('common.save')}
      savingLabel={t('admin.settings.shared.saving')}
      savedLabel={t('admin.settings.shared.saved')}
      saved={mine && Boolean(actionData?.ok)}
      error={
        mine && !actionData?.ok
          ? (actionData?.error ?? t('admin.settings.shared.errorSaving'))
          : null
      }
    />
  );
}

/**
 * @typedef {{
 *   shopName: string,
 *   contactEmail: string,
 *   defaultCurrency: string,
 *   defaultLocale: string,
 *   currencies: string[],
 *   locales: string[],
 *   taxMode: string,
 *   taxRegions: Array<{ country: string, percent: number }>,
 *   shippingZones: Array<Record<string, any>>,
 *   addressValidationProvider: string,
 *   addressValidationProviders: Array<{ id: string, name: string }>,
 *   seoMetaTitle?: string,
 *   seoMetaDescription?: string,
 *   seoTitleTemplate?: string,
 *   seoAllowIndexing?: boolean,
 *   seoGoogleSiteVerification?: string,
 *   seoBingSiteVerification?: string,
 *   seoTwitterHandle?: string,
 *   seoOgImageUrl?: string,
 *   adminLocale: string,
 *   adminAvailableLocales: string[],
 *   users: Array<{
 *     id: string,
 *     name?: string | null,
 *     email?: string | null,
 *     role: string,
 *     emailVerified?: boolean,
 *     createdAt: string | Date,
 *   }>,
 * }} SettingsData
 */

/**
 * @param {import('remix/component').Handle<{
 *   data: SettingsData,
 *   active: string,
 *   returnTo: string,
 *   actionData?: ActionData,
 * }>} handle `active`: the section shown; `returnTo`: where the admin
 *   locale switcher comes back to
 */
export function AdminSettingsPage(handle) {
  return () => {
    const t = getT(handle);
    const { data, active, returnTo, actionData } = handle.props;
    const sections = {
      'general': generalSection(t, data, actionData, returnTo),
      'seo': seoSection(t, data, actionData),
      'currencies': currenciesSection(t, data, actionData),
      'locales': localesSection(t, data, actionData),
      'tax': taxSection(t, data, actionData),
      'shipping': shippingSection(t, data, actionData),
      'address-validation': addressValidationSection(t, data, actionData),
      'admin-users': adminUsersSection(t, data, actionData),
      'email-templates': emailTemplatesSection(t),
    };

    return (
      <div>
        <PageHeader
          title={t('admin.settings.index.title')}
          subtitle={t('admin.settings.index.subtitle')}
        />

        <PanelTabs
          tabs={SETTINGS_SECTIONS.map((name) => ({
            name,
            label: t(SECTION_LABEL_KEYS[name]),
          }))}
          active={active}
          label={t('admin.settings.index.title')}
          className="mb-6"
        />

        {SETTINGS_SECTIONS.map((name) => (
          <div key={name} {...tabPanelProps(name, active)}>
            {sections[name]}
          </div>
        ))}
      </div>
    );
  };
}

/**
 * @param {Translate} t
 * @param {SettingsData} data
 * @param {ActionData | undefined} actionData
 * @param {string} returnTo
 */
function generalSection(t, data, actionData, returnTo) {
  const locales = data.locales.length > 0 ? data.locales : LOCALE_OPTIONS;
  const currencies =
    data.currencies.length > 0 ? data.currencies : AVAILABLE_CURRENCIES;
  return (
    <SectionCard title={t('admin.settings.general.title')}>
      <div className="max-w-lg space-y-6">
        <form method="post" className="space-y-4">
          <input type="hidden" name="intent" value="save-general" />
          <div>
            <FieldLabel htmlFor="settings-shop-name">
              {t('admin.settings.general.shopName')}
            </FieldLabel>
            <input
              id="settings-shop-name"
              type="text"
              name="shopName"
              defaultValue={data.shopName}
              placeholder={t('admin.settings.general.shopNamePlaceholder')}
              className={controlClassName()}
            />
          </div>
          <div>
            <FieldLabel htmlFor="settings-contact-email">
              {t('admin.settings.general.contactEmail')}
            </FieldLabel>
            <input
              id="settings-contact-email"
              type="email"
              name="contactEmail"
              defaultValue={data.contactEmail}
              placeholder={t('admin.settings.general.contactEmailPlaceholder')}
              className={controlClassName()}
            />
          </div>
          <div>
            <FieldLabel htmlFor="settings-default-locale">
              {t('admin.settings.general.defaultLocale')}
            </FieldLabel>
            <select
              id="settings-default-locale"
              name="defaultLocale"
              defaultValue={data.defaultLocale}
              className={controlClassName('pr-8')}
            >
              {locales.map((locale) => (
                <option key={locale} value={locale}>
                  {locale}
                </option>
              ))}
            </select>
          </div>
          <div>
            <FieldLabel htmlFor="settings-default-currency">
              {t('admin.settings.general.defaultCurrency')}
            </FieldLabel>
            <select
              id="settings-default-currency"
              name="defaultCurrency"
              defaultValue={data.defaultCurrency}
              className={controlClassName('pr-8')}
            >
              {currencies.map((currency) => (
                <option key={currency} value={currency}>
                  {currency}
                </option>
              ))}
            </select>
          </div>
          {saveButton(t, actionData, 'save-general')}
        </form>

        {data.adminAvailableLocales?.length > 1 ? (
          <form
            method="post"
            action="/api/set-locale"
            className="border-border border-t pt-6"
          >
            <input type="hidden" name="returnTo" value={returnTo} />
            <FieldLabel htmlFor="admin-locale">
              {t('admin.settings.general.adminLocale')}
            </FieldLabel>
            <AutoSubmitSelect
              id="admin-locale"
              name="locale"
              describedBy="admin-locale-help"
              value={data.adminLocale}
              options={data.adminAvailableLocales.map((locale) => ({
                value: locale,
                label: LOCALE_LABELS[locale] ?? locale,
              }))}
              className={controlClassName('pr-8')}
            />
            <p id="admin-locale-help" className="text-text-muted mt-1 text-xs">
              {t('admin.settings.general.adminLocaleHelp')}
            </p>
          </form>
        ) : null}
      </div>
    </SectionCard>
  );
}

/**
 * @param {Translate} t
 * @param {SettingsData} data
 * @param {ActionData | undefined} actionData
 */
function seoSection(t, data, actionData) {
  return (
    <SectionCard title={t('admin.settings.seo.title')}>
      <form method="post" className="max-w-lg space-y-6">
        <input type="hidden" name="intent" value="save-seo" />

        <p className="text-text-muted text-sm">
          {t('admin.settings.seo.help')}
        </p>

        <div>
          <FieldLabel htmlFor="settings-meta-title">
            {t('admin.settings.seo.metaTitle')}
          </FieldLabel>
          <input
            id="settings-meta-title"
            aria-describedby="settings-meta-title-hint"
            type="text"
            name="metaTitle"
            defaultValue={data.seoMetaTitle}
            placeholder={
              data.shopName || t('admin.settings.seo.metaTitlePlaceholder')
            }
            className={controlClassName()}
          />
          <p
            id="settings-meta-title-hint"
            className="text-text-muted mt-1 text-xs"
          >
            {t('admin.settings.seo.metaTitleHelp')}
          </p>
        </div>

        <div>
          <FieldLabel htmlFor="settings-meta-description">
            {t('admin.settings.seo.metaDescription')}
          </FieldLabel>
          <textarea
            id="settings-meta-description"
            aria-describedby="settings-meta-description-hint"
            name="metaDescription"
            defaultValue={data.seoMetaDescription}
            rows={3}
            placeholder={t('admin.settings.seo.metaDescriptionPlaceholder')}
            className={controlClassName('resize-y')}
          />
          <p
            id="settings-meta-description-hint"
            className="text-text-muted mt-1 text-xs"
          >
            {t('admin.settings.seo.metaDescriptionHelp')}
          </p>
        </div>

        <div>
          <FieldLabel htmlFor="settings-title-template">
            {t('admin.settings.seo.titleTemplate')}
          </FieldLabel>
          <input
            id="settings-title-template"
            aria-describedby="settings-title-template-hint"
            type="text"
            name="titleTemplate"
            defaultValue={data.seoTitleTemplate}
            placeholder={t('admin.settings.seo.titleTemplatePlaceholder')}
            className={controlClassName()}
          />
          <p
            id="settings-title-template-hint"
            className="text-text-muted mt-1 text-xs"
          >
            {t('admin.settings.seo.titleTemplateHelp')}
          </p>
        </div>

        <label className="flex cursor-pointer items-start gap-3">
          <input
            type="checkbox"
            name="allowIndexing"
            defaultChecked={data.seoAllowIndexing}
            className={cx(CHECKBOX_CLASS, 'mt-0.5')}
          />
          <span>
            <span className="text-text block text-sm font-medium">
              {t('admin.settings.seo.allowIndexing')}
            </span>
            <span className="text-text-muted mt-0.5 block text-xs">
              {t('admin.settings.seo.allowIndexingHelp')}
            </span>
          </span>
        </label>

        <div className="border-border border-t pt-6">
          <h3 className="text-text mb-4 text-sm font-semibold">
            {t('admin.settings.seo.verificationHeading')}
          </h3>
          <div className="space-y-4">
            <div>
              <FieldLabel htmlFor="settings-google-site-verification">
                {t('admin.settings.seo.google')}
              </FieldLabel>
              <input
                id="settings-google-site-verification"
                aria-describedby="settings-google-site-verification-hint"
                type="text"
                name="googleSiteVerification"
                defaultValue={data.seoGoogleSiteVerification}
                placeholder={t('admin.settings.seo.verificationPlaceholder')}
                className={controlClassName()}
              />
              <p
                id="settings-google-site-verification-hint"
                className="text-text-muted mt-1 text-xs"
              >
                {t('admin.settings.seo.googleHelp')}
              </p>
            </div>
            <div>
              <FieldLabel htmlFor="settings-bing-site-verification">
                {t('admin.settings.seo.bing')}
              </FieldLabel>
              <input
                id="settings-bing-site-verification"
                type="text"
                name="bingSiteVerification"
                defaultValue={data.seoBingSiteVerification}
                placeholder={t('admin.settings.seo.verificationPlaceholder')}
                className={controlClassName()}
              />
            </div>
          </div>
        </div>

        <div>
          <FieldLabel htmlFor="settings-twitter-handle">
            {t('admin.settings.seo.twitter')}
          </FieldLabel>
          <input
            id="settings-twitter-handle"
            aria-describedby="settings-twitter-handle-hint"
            type="text"
            name="twitterHandle"
            defaultValue={data.seoTwitterHandle}
            placeholder={t('admin.settings.seo.twitterPlaceholder')}
            className={controlClassName()}
          />
          <p
            id="settings-twitter-handle-hint"
            className="text-text-muted mt-1 text-xs"
          >
            {t('admin.settings.seo.twitterHelp')}
          </p>
        </div>

        {saveButton(t, actionData, 'save-seo')}
      </form>

      <div className="border-border mt-8 max-w-lg border-t pt-8">
        <SeoImageUploader
          imageUrl={data.seoOgImageUrl}
          error={
            mediaError(t, actionData, 'upload-seo-image') ??
            mediaError(t, actionData, 'remove-seo-image')
          }
          labels={{
            label: t('admin.settings.seo.imageLabel'),
            help: t('admin.settings.seo.imageHelp'),
            alt: t('admin.settings.seo.imageAlt'),
            remove: t('admin.settings.seo.removeImage'),
            uploading: t('admin.settings.seo.uploading'),
            upload: t('admin.settings.seo.uploadImage'),
            replace: t('admin.settings.seo.replaceImage'),
          }}
        />
      </div>
    </SectionCard>
  );
}

/**
 * The currencies or locales section: a heading and the enabled/default
 * table.
 *
 * @param {Translate} t
 * @param {ActionData | undefined} actionData
 * @param {{
 *   kind: 'currencies' | 'locales',
 *   column: string,
 *   options: string[],
 *   enabled: string[],
 *   defaultValue: string,
 *   defaultName: string,
 * }} section
 */
function enabledDefaultSection(t, actionData, section) {
  const { kind } = section;
  return (
    <div>
      <div className="mb-4">
        <h2 className="text-text text-base font-semibold">
          {t(`admin.settings.${kind}.title`)}
        </h2>
        <p className="text-text-muted mt-1 text-sm">
          {t(`admin.settings.${kind}.help`)}
        </p>
      </div>

      <form method="post" className="space-y-6">
        <input type="hidden" name="intent" value={`save-${kind}`} />
        <EnabledDefaultTable
          name={kind}
          defaultName={section.defaultName}
          options={section.options}
          enabled={section.enabled}
          defaultValue={section.defaultValue}
          labels={{
            option: t(`admin.settings.${kind}.col.${section.column}`),
            enabled: t(`admin.settings.${kind}.col.enabled`),
            default: t(`admin.settings.${kind}.col.default`),
          }}
        />
        {saveButton(t, actionData, `save-${kind}`)}
      </form>
    </div>
  );
}

/**
 * @param {Translate} t
 * @param {SettingsData} data
 * @param {ActionData | undefined} actionData
 */
function currenciesSection(t, data, actionData) {
  return enabledDefaultSection(t, actionData, {
    kind: 'currencies',
    column: 'currency',
    options: AVAILABLE_CURRENCIES,
    enabled: data.currencies,
    defaultValue: data.defaultCurrency,
    defaultName: 'defaultCurrency',
  });
}

/**
 * @param {Translate} t
 * @param {SettingsData} data
 * @param {ActionData | undefined} actionData
 */
function localesSection(t, data, actionData) {
  return enabledDefaultSection(t, actionData, {
    kind: 'locales',
    column: 'locale',
    options: LOCALE_OPTIONS,
    enabled: data.locales,
    defaultValue: data.defaultLocale,
    defaultName: 'defaultLocale',
  });
}

/**
 * @param {Translate} t
 * @param {SettingsData} data
 * @param {ActionData | undefined} actionData
 */
function taxSection(t, data, actionData) {
  return (
    <SectionCard title={t('admin.settings.tax.title')}>
      <form method="post" className="space-y-6">
        <input type="hidden" name="intent" value="save-tax" />
        <TaxFields
          taxMode={data.taxMode}
          regions={data.taxRegions}
          labels={{
            mode: t('admin.settings.tax.mode'),
            modeInclusive: t('admin.settings.tax.modeInclusive'),
            modeExclusive: t('admin.settings.tax.modeExclusive'),
            helpInclusive: t('admin.settings.tax.helpInclusive'),
            helpExclusive: t('admin.settings.tax.helpExclusive'),
            regions: t('admin.settings.tax.regions'),
            addRegion: t('admin.settings.tax.addRegion'),
            empty: t('admin.settings.tax.empty'),
            country: t('admin.settings.tax.country'),
            countryPlaceholder: t('admin.settings.tax.countryPlaceholder'),
            percent: t('admin.settings.tax.percent'),
            removeRegion: t('admin.settings.tax.removeRegion'),
          }}
        />
        {saveButton(t, actionData, 'save-tax')}
      </form>
    </SectionCard>
  );
}

/**
 * @param {Translate} t
 * @param {SettingsData} data
 * @param {ActionData | undefined} actionData
 */
function shippingSection(t, data, actionData) {
  return (
    <SectionCard title={t('admin.settings.shipping.title')}>
      <form method="post" className="space-y-6">
        <input type="hidden" name="intent" value="save-shipping" />
        <ShippingZones
          zones={data.shippingZones}
          labels={{
            help: t('admin.settings.shipping.help'),
            zonesCount: t('admin.settings.shipping.zonesCount'),
            zonesCountOne: t('admin.settings.shipping.zonesCountOne'),
            addZone: t('admin.settings.shipping.addZone'),
            removeZone: t('admin.settings.shipping.removeZone'),
            empty: t('admin.settings.shipping.empty'),
            zoneLabel: t('admin.settings.shipping.zoneLabel'),
            zoneName: t('admin.settings.shipping.zoneName'),
            zoneNamePlaceholder: t(
              'admin.settings.shipping.zoneNamePlaceholder'
            ),
            countries: t('admin.settings.shipping.countries'),
            countriesPlaceholder: t(
              'admin.settings.shipping.countriesPlaceholder'
            ),
            rate: t('admin.settings.shipping.rate'),
            ratePlaceholder: t('admin.settings.shipping.ratePlaceholder'),
            freeOver: t('admin.settings.shipping.freeOver'),
            freeOverPlaceholder: t(
              'admin.settings.shipping.freeOverPlaceholder'
            ),
          }}
        />
        {saveButton(t, actionData, 'save-shipping')}
      </form>
    </SectionCard>
  );
}

/**
 * @param {Translate} t
 * @param {SettingsData} data
 * @param {ActionData | undefined} actionData
 */
function addressValidationSection(t, data, actionData) {
  return (
    <SectionCard title={t('admin.settings.addressValidation.title')}>
      <form method="post" className="space-y-6">
        <input type="hidden" name="intent" value="save-address-validation" />

        <p className="text-text-muted text-sm">
          {t('admin.settings.addressValidation.help')}
        </p>

        <div>
          <FieldLabel htmlFor="settings-provider">
            {t('admin.settings.addressValidation.provider')}
          </FieldLabel>
          <select
            id="settings-provider"
            name="provider"
            defaultValue={data.addressValidationProvider}
            className={controlClassName('mt-1 max-w-md')}
          >
            {data.addressValidationProviders.map((entry) => (
              <option key={entry.id} value={entry.id}>
                {entry.name}
              </option>
            ))}
          </select>
        </div>

        {saveButton(t, actionData, 'save-address-validation')}
      </form>
    </SectionCard>
  );
}

/**
 * @param {Translate} t
 * @param {SettingsData} data
 * @param {ActionData | undefined} actionData
 */
function adminUsersSection(t, data, actionData) {
  const count = data.users.length;
  const inviteHref = '/admin/settings/users/new';
  return (
    <div>
      <div className="mb-4">
        <h2 className="text-text text-base font-semibold">
          {t('admin.settings.adminUsers.title')}
        </h2>
      </div>

      <ErrorAlert
        message={
          actionData?.intent === 'change-role' ? actionData.error : undefined
        }
      />

      <Toolbar className="border-border mb-4 rounded-xl border shadow-xs sm:px-4">
        <ToolbarGroup>
          <span className="text-text-muted text-sm">
            {count === 1
              ? t('admin.settings.adminUsers.usersCountOne', { count })
              : t('admin.settings.adminUsers.usersCount', { count })}
          </span>
        </ToolbarGroup>
        <ToolbarGroup>
          <NewLink
            href={inviteHref}
            icon={UserPlusIcon}
            label={t('admin.settings.adminUsers.invite')}
          />
        </ToolbarGroup>
      </Toolbar>

      {count === 0 ? (
        <EmptyState
          icon={UsersIcon}
          title={t('admin.settings.adminUsers.emptyTitle')}
          description={t('admin.settings.adminUsers.emptyDescription')}
          action={
            <NewLink
              variant="empty"
              href={inviteHref}
              icon={UserPlusIcon}
              label={t('admin.settings.adminUsers.invite')}
            />
          }
        />
      ) : (
        <Table variant="sticky" className="mt-2">
          <THead sticky>
            <tr>
              <Th sticky className="py-3.5 pr-3 pl-1 sm:pl-0">
                {t('admin.settings.adminUsers.col.name')}
              </Th>
              <Th sticky className="px-3 py-3.5">
                {t('admin.settings.adminUsers.col.role')}
              </Th>
              <Th sticky className="hidden px-3 py-3.5 sm:table-cell">
                {t('admin.settings.adminUsers.col.verified')}
              </Th>
              <Th sticky className="hidden px-3 py-3.5 md:table-cell">
                {t('admin.settings.adminUsers.col.joined')}
              </Th>
              <Th sticky className="py-3.5 pr-1 pl-3 sm:pr-0">
                <span className="sr-only">
                  {t('admin.settings.adminUsers.col.actions')}
                </span>
              </Th>
            </tr>
          </THead>
          <TBody sticky>
            {data.users.map((user) => {
              const displayName = user.name || user.email || '—';
              const isAdmin = user.role === 'admin';
              return (
                <Tr key={user.id}>
                  <Td
                    sticky
                    className="text-text py-4 pr-3 pl-1 font-medium whitespace-normal sm:pl-0"
                  >
                    <span className="block min-w-0">
                      <span className="block truncate font-medium">
                        {displayName}
                      </span>
                      <span className="text-text-muted mt-0.5 block truncate font-mono text-xs font-normal">
                        {user.email}
                      </span>
                    </span>
                  </Td>
                  <Td sticky className="px-3 py-4">
                    <Badge tone={isAdmin ? 'accent' : 'neutral'}>
                      {user.role}
                    </Badge>
                  </Td>
                  <Td sticky className="hidden px-3 py-4 sm:table-cell">
                    <Badge tone={user.emailVerified ? 'success' : 'warn'}>
                      {user.emailVerified
                        ? t('admin.settings.adminUsers.verified')
                        : t('admin.settings.adminUsers.pending')}
                    </Badge>
                  </Td>
                  <Td
                    sticky
                    className="hidden px-3 py-4 tabular-nums md:table-cell"
                  >
                    {formatShortDate(user.createdAt)}
                  </Td>
                  <Td
                    sticky
                    className="py-4 pr-1 pl-3 text-right text-sm font-medium sm:pr-0"
                  >
                    <form method="post" className="inline">
                      <input type="hidden" name="intent" value="change-role" />
                      <input type="hidden" name="userId" value={user.id} />
                      <input
                        type="hidden"
                        name="role"
                        value={isAdmin ? 'staff' : 'admin'}
                      />
                      <button
                        type="submit"
                        className="text-accent hover:text-accent-hover disabled:opacity-50"
                        title={
                          isAdmin
                            ? t('admin.settings.adminUsers.switchToStaff')
                            : t('admin.settings.adminUsers.switchToAdmin')
                        }
                      >
                        {isAdmin
                          ? t('admin.settings.adminUsers.makeStaff')
                          : t('admin.settings.adminUsers.makeAdmin')}
                        <span className="sr-only">, {displayName}</span>
                      </button>
                    </form>
                  </Td>
                </Tr>
              );
            })}
          </TBody>
        </Table>
      )}
    </div>
  );
}

/** @param {Translate} t */
function emailTemplatesSection(t) {
  return (
    <SectionCard title={t('admin.settings.emailTemplates.title')}>
      <p className="text-text-muted mb-4 text-sm">
        {t('admin.settings.emailTemplates.introBefore')}{' '}
        <a href="/admin/plugins" className="text-accent underline">
          {t('admin.settings.emailTemplates.pluginsLink')}
        </a>
        {t('admin.settings.emailTemplates.introAfter')}
      </p>
      <div className="space-y-3">
        {EMAIL_TEMPLATE_KEYS.map((template) => (
          <div
            key={template.key}
            className="border-border flex items-start justify-between rounded-lg border px-4 py-3"
          >
            <div>
              <p className="text-text text-sm font-medium">
                {t(template.nameKey)}
              </p>
              <p className="text-text-muted mt-0.5 text-xs">
                {t(template.descriptionKey)}
              </p>
            </div>
            <span
              className="text-text-muted ml-4 shrink-0 text-xs italic"
              title={t('admin.settings.emailTemplates.previewTitle')}
            >
              {t('admin.settings.emailTemplates.previewSoon')}
            </span>
          </div>
        ))}
      </div>
    </SectionCard>
  );
}

/**
 * /admin/settings/users/new: invite a staff member.
 *
 * @param {import('remix/component').Handle<{
 *   actionData?: { ok?: boolean, error?: string },
 * }>} handle
 */
export function AdminInviteUserPage(handle) {
  return () => {
    const t = getT(handle);
    const { actionData } = handle.props;
    const created = Boolean(actionData?.ok);

    return (
      <div className="mx-auto max-w-5xl">
        <PageHeader
          sticky
          breadcrumbs={
            <Breadcrumbs
              items={[
                {
                  label: t('admin.settings.usersNew.breadcrumbSettings'),
                  href: '/admin/settings',
                },
                { label: t('admin.settings.usersNew.breadcrumb') },
              ]}
            />
          }
          title={t('admin.settings.usersNew.title')}
          subtitle={t('admin.settings.usersNew.subtitle')}
        />

        <SuccessAlert
          message={created ? t('admin.settings.usersNew.success') : null}
        />

        <ErrorAlert message={actionData?.error} />

        <form method="post" id="admin-user-editor-form">
          <div className="space-y-12">
            <FormSection
              title={t('admin.settings.usersNew.cardTitle')}
              description={t('admin.settings.usersNew.cardDescription')}
              last
            >
              <div className="grid max-w-2xl grid-cols-1 gap-x-6 gap-y-8 sm:grid-cols-6">
                <Field
                  className="sm:col-span-3"
                  label={t('admin.settings.usersNew.email')}
                  htmlFor="admin-email"
                >
                  <Input
                    id="admin-email"
                    name="email"
                    type="email"
                    required
                    placeholder={t('admin.settings.usersNew.emailPlaceholder')}
                    disabled={created}
                  />
                </Field>
                <Field
                  className="sm:col-span-3"
                  label={t('admin.settings.usersNew.name')}
                  htmlFor="admin-name"
                >
                  <Input
                    id="admin-name"
                    name="name"
                    placeholder={t('admin.settings.usersNew.namePlaceholder')}
                    disabled={created}
                  />
                </Field>
              </div>
            </FormSection>
          </div>
        </form>

        <EditorActions
          cancelHref="/admin/settings"
          cancelLabel={created ? t('admin.settings.usersNew.back') : undefined}
          form="admin-user-editor-form"
          submitLabel={
            created ? undefined : t('admin.settings.usersNew.sendButton')
          }
        />
      </div>
    );
  };
}
