// app/ui/admin/marketing-page.jsx
// /admin/marketing and its three create pages (ports of
// app/routes/admin/marketing/index.jsx and
// app/components/admin/marketing-{segment,campaign,sequence}-editor.jsx, same
// markup and classes).

import { Breadcrumbs } from '#/ui/admin/breadcrumbs';
import { Card, CardHeader } from '#/ui/admin/card';
import { EditorActions } from '#/ui/admin/editor-actions';
import { PageHeader } from '#/ui/admin/page-header';
import { ErrorAlert } from '#/ui/admin/public/alert';
import { FormSection } from '#/ui/admin/public/form-section';
import { adminLinkProps } from '#/ui/admin/remix-paths';
import { getT } from '#/ui/app-context';
import { Field, Input, Select, Textarea } from '#/ui/public/form';
import { PlusIcon } from '#/ui/public/icons/outline-24';

const MARKETING_HREF = '/admin/marketing';
const NEW_SEGMENT_HREF = '/admin/marketing/segments/new';
const NEW_CAMPAIGN_HREF = '/admin/marketing/campaigns/new';
const NEW_SEQUENCE_HREF = '/admin/marketing/sequences/new';

const CTA_CLASS =
  'bg-accent text-accent-fg hover:bg-accent-hover focus-visible:outline-accent inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-semibold shadow-sm transition focus-visible:outline focus-visible:outline-offset-2';
const SECONDARY_CLASS =
  'border-border bg-surface text-text hover:bg-surface-2 focus-visible:outline-accent inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-sm font-semibold shadow-sm transition focus-visible:outline focus-visible:outline-offset-2';

/**
 * @param {import('remix/component').Handle<{ href: string, label: string }>} handle
 */
function CtaLink(handle) {
  return () => {
    const { href, label } = handle.props;
    return (
      <a href={href} className={CTA_CLASS} {...adminLinkProps(href)}>
        <PlusIcon className="h-4 w-4" />
        {label}
      </a>
    );
  };
}

/**
 * The empty-list line: "{empty} {link}."
 *
 * @param {import('remix/component').Handle<{
 *   empty: string,
 *   href: string,
 *   label: string,
 * }>} handle
 */
function EmptyItem(handle) {
  return () => {
    const { empty, href, label } = handle.props;
    return (
      <li>
        {empty}{' '}
        <a
          href={href}
          className="text-accent hover:underline"
          {...adminLinkProps(href)}
        >
          {label}
        </a>
        .
      </li>
    );
  };
}

/**
 * @param {import('remix/component').Handle<{
 *   segments: Array<{ id: string, name: string, _count: { campaigns: number } }>,
 *   campaigns: Array<{
 *     id: string,
 *     name: string,
 *     status: string,
 *     _count: { deliveries: number },
 *   }>,
 *   sequences: Array<{
 *     id: string,
 *     name: string,
 *     stepNumber: number,
 *     delayMinutes: number,
 *     active: boolean,
 *   }>,
 * }>} handle
 */
export function AdminMarketingPage(handle) {
  return () => {
    const t = getT(handle);
    const { segments, campaigns, sequences } = handle.props;

    return (
      <div>
        <PageHeader
          title={t('admin.marketing.index.title')}
          subtitle={t('admin.marketing.index.subtitle')}
        />

        <div className="space-y-6">
          <Card>
            <CardHeader
              title={t('admin.marketing.index.segments')}
              action={
                <CtaLink
                  href={NEW_SEGMENT_HREF}
                  label={t('admin.marketing.index.newSegment')}
                />
              }
            />
            <ul className="text-text-muted space-y-1 text-sm">
              {segments.length === 0 ? (
                <EmptyItem
                  empty={t('admin.marketing.index.noSegments')}
                  href={NEW_SEGMENT_HREF}
                  label={t('admin.marketing.index.createFirstSegment')}
                />
              ) : (
                segments.map((s) => (
                  <li key={s.id}>
                    {t('admin.marketing.index.segmentMeta', {
                      name: s.name,
                      count: s._count.campaigns,
                    })}
                  </li>
                ))
              )}
            </ul>
          </Card>

          <Card>
            <CardHeader
              title={t('admin.marketing.index.campaigns')}
              action={
                <CtaLink
                  href={NEW_CAMPAIGN_HREF}
                  label={t('admin.marketing.index.newCampaign')}
                />
              }
            />
            <ul className="text-text-muted space-y-2 text-sm">
              {campaigns.length === 0 ? (
                <EmptyItem
                  empty={t('admin.marketing.index.noCampaigns')}
                  href={NEW_CAMPAIGN_HREF}
                  label={t('admin.marketing.index.createFirstCampaign')}
                />
              ) : (
                campaigns.map((c) => (
                  <li key={c.id} className="flex items-center gap-3">
                    <span>
                      {t('admin.marketing.index.campaignMeta', {
                        name: c.name,
                        status: c.status,
                        count: c._count.deliveries,
                      })}
                    </span>
                    {c.status !== 'sent' ? (
                      <form method="post">
                        <input
                          type="hidden"
                          name="intent"
                          value="send-campaign"
                        />
                        <input type="hidden" name="campaignId" value={c.id} />
                        <button
                          type="submit"
                          className="text-accent hover:underline"
                        >
                          {t('admin.marketing.index.send')}
                        </button>
                      </form>
                    ) : null}
                  </li>
                ))
              )}
            </ul>
          </Card>

          <Card>
            <CardHeader
              title={t('admin.marketing.index.sequences')}
              action={
                <div className="flex flex-wrap items-center gap-2">
                  <form method="post">
                    <input
                      type="hidden"
                      name="intent"
                      value="run-abandoned-cart-sequence"
                    />
                    <button type="submit" className={SECONDARY_CLASS}>
                      {t('admin.marketing.index.runNow')}
                    </button>
                  </form>
                  <CtaLink
                    href={NEW_SEQUENCE_HREF}
                    label={t('admin.marketing.index.newStep')}
                  />
                </div>
              }
            />
            <ul className="text-text-muted space-y-1 text-sm">
              {sequences.length === 0 ? (
                <EmptyItem
                  empty={t('admin.marketing.index.noSequences')}
                  href={NEW_SEQUENCE_HREF}
                  label={t('admin.marketing.index.addFirstStep')}
                />
              ) : (
                sequences.map((s) => (
                  <li key={s.id}>
                    {t('admin.marketing.index.sequenceMeta', {
                      step: s.stepNumber,
                      name: s.name,
                      delay: s.delayMinutes,
                      status: s.active
                        ? t('admin.marketing.index.active')
                        : t('admin.marketing.index.inactive'),
                    })}
                  </li>
                ))
              )}
            </ul>
          </Card>
        </div>
      </div>
    );
  };
}

/**
 * The page frame of the three create pages: sticky header with breadcrumbs,
 * the error, the form (one FormSection) and the bottom bar.
 *
 * @param {import('remix/component').Handle<{
 *   prefix: string,
 *   formId: string,
 *   error?: string,
 *   children?: import('remix/component').RemixNode,
 * }>} handle `prefix`: the i18n prefix (`admin.marketing.segmentsNew`)
 */
function MarketingEditor(handle) {
  return () => {
    const t = getT(handle);
    const { prefix, formId, error, children } = handle.props;
    return (
      <div className="mx-auto max-w-5xl">
        <PageHeader
          sticky
          breadcrumbs={
            <Breadcrumbs
              items={[
                { label: t(`${prefix}.breadcrumb`), href: MARKETING_HREF },
                { label: t(`${prefix}.title`) },
              ]}
            />
          }
          title={t(`${prefix}.title`)}
          subtitle={t(`${prefix}.subtitle`)}
        />

        <ErrorAlert message={error} />

        <form method="post" id={formId}>
          <div className="space-y-12">
            <FormSection
              title={t(`${prefix}.cardTitle`)}
              description={t(`${prefix}.cardDescription`)}
              last
            >
              <div className="grid max-w-2xl grid-cols-1 gap-x-6 gap-y-8 sm:grid-cols-6">
                {children}
              </div>
            </FormSection>
          </div>
        </form>

        <EditorActions
          cancelHref={MARKETING_HREF}
          form={formId}
          submitLabel={t(`${prefix}.createButton`)}
        />
      </div>
    );
  };
}

/**
 * @param {import('remix/component').Handle<{
 *   groups: Array<{ id: string, name: string }>,
 *   actionData?: { error?: string },
 * }>} handle
 */
export function AdminMarketingSegmentPage(handle) {
  return () => {
    const t = getT(handle);
    const { groups, actionData } = handle.props;
    return (
      <MarketingEditor
        prefix="admin.marketing.segmentsNew"
        formId="marketing-segment-editor-form"
        error={actionData?.error}
      >
        <Field
          className="sm:col-span-3"
          label={t('admin.marketing.segmentsNew.name')}
          htmlFor="segment-name"
        >
          <Input
            id="segment-name"
            name="name"
            required
            placeholder={t('admin.marketing.segmentsNew.namePlaceholder')}
          />
        </Field>
        <Field
          className="sm:col-span-3"
          label={t('admin.marketing.segmentsNew.minOrders')}
          htmlFor="segment-min-orders"
        >
          <Input
            id="segment-min-orders"
            name="minOrders"
            type="number"
            min="0"
            placeholder={t('admin.marketing.segmentsNew.minOrdersPlaceholder')}
          />
        </Field>
        <Field
          className="sm:col-span-3"
          label={t('admin.marketing.segmentsNew.minSpent')}
          htmlFor="segment-min-spent"
        >
          <Input
            id="segment-min-spent"
            name="minSpentCents"
            type="number"
            min="0"
            placeholder={t('admin.marketing.segmentsNew.minSpentPlaceholder')}
          />
        </Field>
        <Field
          className="sm:col-span-3"
          label={t('admin.marketing.segmentsNew.customerGroup')}
          htmlFor="segment-group"
        >
          <Select id="segment-group" name="customerGroupId" defaultValue="">
            <option value="">
              {t('admin.marketing.segmentsNew.anyGroup')}
            </option>
            {groups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </Select>
        </Field>
      </MarketingEditor>
    );
  };
}

/**
 * @param {import('remix/component').Handle<{
 *   segments: Array<{ id: string, name: string }>,
 *   actionData?: { error?: string },
 * }>} handle
 */
export function AdminMarketingCampaignPage(handle) {
  return () => {
    const t = getT(handle);
    const { segments, actionData } = handle.props;
    return (
      <MarketingEditor
        prefix="admin.marketing.campaignsNew"
        formId="marketing-campaign-editor-form"
        error={actionData?.error}
      >
        <Field
          className="sm:col-span-3"
          label={t('admin.marketing.campaignsNew.segment')}
          htmlFor="campaign-segment"
        >
          <Select
            id="campaign-segment"
            name="segmentId"
            required
            defaultValue=""
          >
            <option value="" disabled>
              {t('admin.marketing.campaignsNew.selectSegment')}
            </option>
            {segments.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field
          className="sm:col-span-3"
          label={t('admin.marketing.campaignsNew.name')}
          htmlFor="campaign-name"
        >
          <Input
            id="campaign-name"
            name="name"
            required
            placeholder={t('admin.marketing.campaignsNew.namePlaceholder')}
          />
        </Field>
        <Field
          className="col-span-full"
          label={t('admin.marketing.campaignsNew.subject')}
          htmlFor="campaign-subject"
        >
          <Input
            id="campaign-subject"
            name="subject"
            required
            placeholder={t('admin.marketing.campaignsNew.subjectPlaceholder')}
          />
        </Field>
        <Field
          className="col-span-full"
          label={t('admin.marketing.campaignsNew.body')}
          htmlFor="campaign-body"
        >
          <Textarea
            id="campaign-body"
            name="bodyHtml"
            required
            rows={8}
            placeholder={t('admin.marketing.campaignsNew.bodyPlaceholder')}
          />
        </Field>
      </MarketingEditor>
    );
  };
}

/**
 * @param {import('remix/component').Handle<{ actionData?: { error?: string } }>} handle
 */
export function AdminMarketingSequencePage(handle) {
  return () => {
    const t = getT(handle);
    const { actionData } = handle.props;
    return (
      <MarketingEditor
        prefix="admin.marketing.sequencesNew"
        formId="marketing-sequence-editor-form"
        error={actionData?.error}
      >
        <Field
          className="sm:col-span-3"
          label={t('admin.marketing.sequencesNew.name')}
          htmlFor="sequence-name"
        >
          <Input
            id="sequence-name"
            name="name"
            required
            placeholder={t('admin.marketing.sequencesNew.namePlaceholder')}
          />
        </Field>
        <Field
          className="sm:col-span-3"
          label={t('admin.marketing.sequencesNew.stepNumber')}
          htmlFor="sequence-step"
        >
          <Input
            id="sequence-step"
            name="stepNumber"
            type="number"
            min="1"
            defaultValue="1"
          />
        </Field>
        <Field
          className="sm:col-span-3"
          label={t('admin.marketing.sequencesNew.delay')}
          htmlFor="sequence-delay"
        >
          <Input
            id="sequence-delay"
            name="delayMinutes"
            type="number"
            min="1"
            defaultValue="60"
          />
        </Field>
        <Field
          className="sm:col-span-3"
          label={t('admin.marketing.sequencesNew.subject')}
          htmlFor="sequence-subject"
        >
          <Input
            id="sequence-subject"
            name="subject"
            required
            placeholder={t('admin.marketing.sequencesNew.subjectPlaceholder')}
          />
        </Field>
      </MarketingEditor>
    );
  };
}
