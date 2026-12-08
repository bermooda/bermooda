// app/ui/admin/subscriptions-page.jsx
// /admin/subscriptions, /admin/subscriptions/new and
// /admin/subscriptions/:id (ports of app/routes/admin/subscriptions/index.jsx
// and app/components/admin/subscription-plan-editor.jsx, same markup and
// classes): subscription plans and the plan editor.

import { Badge } from '#/ui/admin/badge.jsx';
import { Breadcrumbs } from '#/ui/admin/breadcrumbs.jsx';
import { EditorActions } from '#/ui/admin/editor-actions.jsx';
import { EmptyState } from '#/ui/admin/empty-state.jsx';
import { PageHeader } from '#/ui/admin/page-header.jsx';
import { Pagination } from '#/ui/admin/pagination.jsx';
import { NewLink } from '#/ui/admin/primary-link.jsx';
import { ErrorAlert } from '#/ui/admin/public/alert.jsx';
import { FormSection } from '#/ui/admin/public/form-section.jsx';
import { Table, TBody, Td, Th, THead, Tr } from '#/ui/admin/public/table.jsx';
import { Toolbar, ToolbarGroup } from '#/ui/admin/toolbar.jsx';
import { getT } from '#/ui/app-context.jsx';
import { Field, Input, Select } from '#/ui/public/form.jsx';
import { ArrowPathIcon } from '#/ui/public/icons/outline-24.js';

/**
 * @typedef {{
 *   id: string,
 *   name: string,
 *   interval: string,
 *   intervalCount: number,
 *   active: boolean,
 *   variant?: { sku?: string | null } | null,
 * }} SubscriptionPlan
 */

/**
 * @param {import('remix/component').Handle<{
 *   plans: SubscriptionPlan[],
 *   total: number,
 *   page: number,
 *   totalPages: number,
 *   search: string,
 * }>} handle `search` is the request's query string (kept by paging)
 */
export function AdminSubscriptionsPage(handle) {
  return () => {
    const t = getT(handle);
    const { plans, total, page, totalPages, search } = handle.props;

    return (
      <div>
        <PageHeader
          title={t('admin.subscriptions.index.title')}
          subtitle={t('admin.subscriptions.index.subtitle')}
          actions={
            <NewLink
              href="/admin/subscriptions/new"
              label={t('admin.subscriptions.index.newButton')}
            />
          }
        />

        <Toolbar className="border-border mb-4 rounded-xl border shadow-xs sm:px-4">
          <ToolbarGroup>
            <span className="text-text-muted text-sm">
              {total === 1
                ? t('admin.subscriptions.index.resultsOne', { count: total })
                : t('admin.subscriptions.index.results', { count: total })}
            </span>
          </ToolbarGroup>
        </Toolbar>

        {plans.length === 0 ? (
          <EmptyState
            icon={ArrowPathIcon}
            title={t('admin.subscriptions.index.emptyTitle')}
            description={t('admin.subscriptions.index.emptyDescription')}
            action={
              <NewLink
                variant="empty"
                href="/admin/subscriptions/new"
                label={t('admin.subscriptions.index.newButton')}
              />
            }
          />
        ) : (
          <Table variant="sticky" className="mt-2">
            <THead sticky>
              <tr>
                <Th sticky className="py-3.5 pr-3 pl-1 sm:pl-0">
                  {t('admin.subscriptions.index.col.plan')}
                </Th>
                <Th sticky className="px-3 py-3.5">
                  {t('admin.subscriptions.index.col.interval')}
                </Th>
                <Th sticky className="px-3 py-3.5">
                  {t('admin.subscriptions.index.col.status')}
                </Th>
                <Th sticky className="py-3.5 pr-1 pl-3 sm:pr-0">
                  <span className="sr-only">
                    {t('admin.subscriptions.index.col.edit')}
                  </span>
                </Th>
              </tr>
            </THead>
            <TBody sticky>
              {plans.map((plan) => {
                const href = `/admin/subscriptions/${plan.id}`;
                return (
                  <Tr
                    key={plan.id}
                    role="link"
                    tabIndex={0}
                    data-href={href}
                    className="group cursor-pointer"
                  >
                    <Td
                      sticky
                      className="text-text py-4 pr-3 pl-1 font-medium whitespace-normal sm:pl-0"
                    >
                      <span className="block min-w-0">
                        <span className="group-hover:text-accent block truncate font-medium transition-colors">
                          {plan.name}
                        </span>
                        {plan.variant?.sku ? (
                          <span className="text-text-muted mt-0.5 block truncate font-mono text-xs font-normal">
                            {plan.variant.sku}
                          </span>
                        ) : null}
                      </span>
                    </Td>
                    <Td sticky className="px-3 py-4">
                      {t('admin.subscriptions.index.intervalMeta', {
                        count: plan.intervalCount,
                        interval: plan.interval,
                      })}
                    </Td>
                    <Td sticky className="px-3 py-4">
                      <Badge tone={plan.active ? 'success' : 'neutral'}>
                        {plan.active
                          ? t('admin.subscriptions.status.active')
                          : t('admin.subscriptions.status.inactive')}
                      </Badge>
                    </Td>
                    <Td
                      sticky
                      className="py-4 pr-1 pl-3 text-right text-sm font-medium sm:pr-0"
                    >
                      <a
                        href={href}
                        className="text-accent hover:text-accent-hover"
                      >
                        {t('admin.subscriptions.index.edit')}
                        <span className="sr-only">, {plan.name}</span>
                      </a>
                    </Td>
                  </Tr>
                );
              })}
            </TBody>
          </Table>
        )}

        <Pagination page={page} totalPages={totalPages} search={search} />
      </div>
    );
  };
}

const CHECKBOX_CLASS =
  'border-border text-accent focus:ring-accent bg-surface h-4 w-4 rounded';

/**
 * The plan editor, for a new plan (`mode` `create`, with a variant picker)
 * or an existing one (`edit`, with the active toggle).
 *
 * @param {import('remix/component').Handle<{
 *   mode?: 'create' | 'edit',
 *   plan?: Partial<SubscriptionPlan>,
 *   variants?: Array<{
 *     id: string,
 *     sku?: string | null,
 *     product?: { title?: string | null } | null,
 *   }>,
 *   actionData?: { error?: string },
 * }>} handle
 */
export function AdminSubscriptionPlanPage(handle) {
  return () => {
    const t = getT(handle);
    const {
      mode = 'edit',
      plan = {},
      variants = [],
      actionData,
    } = handle.props;
    const isCreate = mode === 'create';

    const displayTitle = isCreate
      ? t('admin.subscriptions.new.title')
      : plan.name || t('admin.subscriptions.new.title');

    const subtitle = isCreate ? (
      t('admin.subscriptions.new.subtitle')
    ) : (
      <span className="inline-flex flex-wrap items-center gap-2">
        <Badge tone={plan.active ? 'success' : 'neutral'}>
          {plan.active
            ? t('admin.subscriptions.status.active')
            : t('admin.subscriptions.status.inactive')}
        </Badge>
        <span>{t('admin.subscriptions.edit.subtitle')}</span>
      </span>
    );

    return (
      <div className="mx-auto max-w-5xl">
        <PageHeader
          sticky
          breadcrumbs={
            <Breadcrumbs
              items={[
                {
                  label: isCreate
                    ? t('admin.subscriptions.new.breadcrumb')
                    : t('admin.subscriptions.edit.breadcrumb'),
                  href: '/admin/subscriptions',
                },
                {
                  label: isCreate
                    ? t('admin.subscriptions.index.newButton')
                    : displayTitle,
                },
              ]}
            />
          }
          title={displayTitle}
          subtitle={subtitle}
        />

        <ErrorAlert message={actionData?.error} />

        <form method="post" id="subscription-plan-editor-form">
          <div className="space-y-12">
            <FormSection
              title={
                isCreate
                  ? t('admin.subscriptions.new.cardTitle')
                  : t('admin.subscriptions.edit.cardTitle')
              }
              description={
                isCreate
                  ? t('admin.subscriptions.new.cardDescription')
                  : undefined
              }
              last
            >
              <div className="grid max-w-2xl grid-cols-1 gap-x-6 gap-y-8 sm:grid-cols-6">
                <Field
                  className="sm:col-span-3"
                  label={
                    isCreate
                      ? t('admin.subscriptions.new.name')
                      : t('admin.subscriptions.edit.name')
                  }
                  htmlFor="plan-name"
                >
                  <Input
                    id="plan-name"
                    name="name"
                    required
                    defaultValue={plan.name ?? ''}
                    placeholder={
                      isCreate
                        ? t('admin.subscriptions.new.namePlaceholder')
                        : undefined
                    }
                  />
                </Field>
                {isCreate ? (
                  <Field
                    className="sm:col-span-3"
                    label={t('admin.subscriptions.new.variant')}
                    htmlFor="plan-variant"
                  >
                    <Select id="plan-variant" name="variantId">
                      <option value="">
                        {t('admin.subscriptions.new.variantNone')}
                      </option>
                      {variants.map((variant) => (
                        <option key={variant.id} value={variant.id}>
                          {variant.sku ?? variant.id} —{' '}
                          {variant.product?.title ??
                            t('admin.subscriptions.new.productFallback')}
                        </option>
                      ))}
                    </Select>
                  </Field>
                ) : null}
                <Field
                  className="sm:col-span-3"
                  label={
                    isCreate
                      ? t('admin.subscriptions.new.interval')
                      : t('admin.subscriptions.edit.interval')
                  }
                  htmlFor="plan-interval"
                >
                  <Select
                    id="plan-interval"
                    name="interval"
                    defaultValue={plan.interval ?? 'month'}
                  >
                    <option value="day">
                      {t('admin.subscriptions.new.intervalDay')}
                    </option>
                    <option value="week">
                      {t('admin.subscriptions.new.intervalWeek')}
                    </option>
                    <option value="month">
                      {t('admin.subscriptions.new.intervalMonth')}
                    </option>
                    <option value="year">
                      {t('admin.subscriptions.new.intervalYear')}
                    </option>
                  </Select>
                </Field>
                <Field
                  className="sm:col-span-3"
                  label={
                    isCreate
                      ? t('admin.subscriptions.new.every')
                      : t('admin.subscriptions.edit.every')
                  }
                  htmlFor="plan-interval-count"
                >
                  <Input
                    id="plan-interval-count"
                    name="intervalCount"
                    type="number"
                    min="1"
                    defaultValue={plan.intervalCount ?? 1}
                  />
                </Field>
                {!isCreate ? (
                  <>
                    <div className="col-span-full">
                      <label className="text-text flex cursor-pointer items-center gap-3 text-sm/6">
                        <input
                          type="checkbox"
                          name="active"
                          defaultChecked={Boolean(plan.active)}
                          className={CHECKBOX_CLASS}
                        />
                        {t('admin.subscriptions.edit.active')}
                      </label>
                    </div>
                    {plan.variant?.sku ? (
                      <p className="text-text-muted col-span-full text-sm">
                        {t('admin.subscriptions.edit.linkedVariant', {
                          sku: plan.variant.sku,
                        })}
                      </p>
                    ) : null}
                  </>
                ) : null}
              </div>
            </FormSection>
          </div>
        </form>

        <EditorActions
          cancelHref="/admin/subscriptions"
          form="subscription-plan-editor-form"
          submitLabel={
            isCreate
              ? t('admin.subscriptions.new.create')
              : t('admin.subscriptions.edit.save')
          }
        />
      </div>
    );
  };
}
