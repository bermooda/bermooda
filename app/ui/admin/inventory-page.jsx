// app/ui/admin/inventory-page.jsx
// /admin/inventory and /admin/inventory/new (ports of
// app/routes/admin/inventory/index.jsx and
// app/components/admin/inventory-location-editor.jsx, same markup and
// classes): stock per variant and location, and the new location form.

import { Badge } from '#/ui/admin/badge.jsx';
import { Breadcrumbs } from '#/ui/admin/breadcrumbs.jsx';
import { EditorActions } from '#/ui/admin/editor-actions.jsx';
import { EmptyState } from '#/ui/admin/empty-state.jsx';
import { PageHeader } from '#/ui/admin/page-header.jsx';
import { NewLink } from '#/ui/admin/primary-link.jsx';
import { ErrorAlert } from '#/ui/admin/public/alert.jsx';
import { FormSection } from '#/ui/admin/public/form-section.jsx';
import { Table, TBody, Td, Th, THead, Tr } from '#/ui/admin/public/table.jsx';
import { getT } from '#/ui/app-context.jsx';
import { Button } from '#/ui/public/button.jsx';
import { Field, Input } from '#/ui/public/form.jsx';
import { BuildingStorefrontIcon } from '#/ui/public/icons/outline-24.js';

/**
 * @param {import('remix/component').Handle<{
 *   locations: Array<{
 *     id: string,
 *     name: string,
 *     code: string,
 *     isDefault: boolean,
 *   }>,
 *   variants: Array<{ id: string, sku: string | null, inventoryCount: number }>,
 *   levelsByVariant: Record<string, Array<{ locationId: string, quantity: number }>>,
 * }>} handle
 */
export function AdminInventoryPage(handle) {
  return () => {
    const t = getT(handle);
    const { locations, variants, levelsByVariant } = handle.props;

    return (
      <div>
        <PageHeader
          title={t('admin.inventory.index.title')}
          subtitle={t('admin.inventory.index.subtitle')}
          actions={
            <NewLink
              href="/admin/inventory/new"
              label={t('admin.inventory.index.newButton')}
            />
          }
        />

        {variants.length === 0 ? (
          <EmptyState
            icon={BuildingStorefrontIcon}
            title={t('admin.inventory.index.emptyTitle')}
            description={t('admin.inventory.index.emptyDescription')}
          />
        ) : (
          <Table variant="sticky" className="mt-2">
            <THead sticky>
              <tr>
                <Th sticky className="py-3.5 pr-3 pl-1 sm:pl-0">
                  {t('admin.inventory.index.col.variant')}
                </Th>
                <Th sticky className="px-3 py-3.5 text-right">
                  {t('admin.inventory.index.col.total')}
                </Th>
                {locations.map((location) => (
                  <Th key={location.id} sticky className="px-3 py-3.5">
                    <span className="flex items-center gap-2">
                      {location.name}
                      {location.isDefault && (
                        <Badge>{t('admin.inventory.index.defaultBadge')}</Badge>
                      )}
                    </span>
                    <span className="text-text-muted block font-mono text-xs font-normal">
                      {location.code}
                    </span>
                  </Th>
                ))}
              </tr>
            </THead>
            <TBody sticky>
              {variants.map((variant) => {
                const levels = levelsByVariant[variant.id] ?? [];
                return (
                  <Tr key={variant.id}>
                    <Td
                      sticky
                      className="text-text py-4 pr-3 pl-1 font-mono font-medium sm:pl-0"
                    >
                      {variant.sku || variant.id}
                    </Td>
                    <Td sticky className="px-3 py-4 text-right tabular-nums">
                      {variant.inventoryCount}
                    </Td>
                    {locations.map((location) => {
                      const level = levels.find(
                        (entry) => entry.locationId === location.id
                      );
                      return (
                        <Td key={location.id} sticky className="px-3 py-3">
                          {level ? (
                            <form
                              method="post"
                              className="flex items-center gap-2"
                            >
                              <input
                                type="hidden"
                                name="intent"
                                value="update-level"
                              />
                              <input
                                type="hidden"
                                name="variantId"
                                value={variant.id}
                              />
                              <input
                                type="hidden"
                                name="locationId"
                                value={location.id}
                              />
                              <Input
                                name="quantity"
                                type="number"
                                min="0"
                                defaultValue={level.quantity}
                                aria-label={`${variant.sku || variant.id} — ${location.name}`}
                                className="w-24 tabular-nums"
                              />
                              <Button type="submit" variant="secondary">
                                {t('common.save')}
                              </Button>
                            </form>
                          ) : (
                            <span className="text-text-muted">—</span>
                          )}
                        </Td>
                      );
                    })}
                  </Tr>
                );
              })}
            </TBody>
          </Table>
        )}
      </div>
    );
  };
}

const CHECKBOX_CLASS =
  'border-border text-accent focus:ring-accent bg-surface h-4 w-4 rounded';

/**
 * @param {import('remix/component').Handle<{
 *   actionData?: { error?: string },
 * }>} handle
 */
export function AdminNewInventoryLocationPage(handle) {
  return () => {
    const t = getT(handle);
    const { actionData } = handle.props;

    return (
      <div className="mx-auto max-w-5xl">
        <PageHeader
          sticky
          breadcrumbs={
            <Breadcrumbs
              items={[
                {
                  label: t('admin.inventory.new.breadcrumbInventory'),
                  href: '/admin/inventory',
                },
                { label: t('admin.inventory.new.breadcrumbNew') },
              ]}
            />
          }
          title={t('admin.inventory.new.title')}
          subtitle={t('admin.inventory.new.subtitle')}
        />

        <ErrorAlert message={actionData?.error} />

        <form method="post" id="inventory-location-editor-form">
          <div className="space-y-12">
            <FormSection
              title={t('admin.inventory.new.cardTitle')}
              description={t('admin.inventory.new.cardDescription')}
              last
            >
              <div className="grid max-w-2xl grid-cols-1 gap-x-6 gap-y-8 sm:grid-cols-6">
                <Field
                  className="sm:col-span-3"
                  label={t('admin.inventory.new.name')}
                  htmlFor="location-name"
                >
                  <Input
                    id="location-name"
                    name="name"
                    required
                    placeholder={t('admin.inventory.new.namePlaceholder')}
                  />
                </Field>
                <Field
                  className="sm:col-span-3"
                  label={t('admin.inventory.new.code')}
                  htmlFor="location-code"
                >
                  <Input
                    id="location-code"
                    name="code"
                    required
                    placeholder={t('admin.inventory.new.codePlaceholder')}
                  />
                </Field>
                <Field
                  className="col-span-full"
                  label={t('admin.inventory.new.pickup')}
                  htmlFor="allows-pickup"
                >
                  <label className="text-text flex cursor-pointer items-center gap-3 text-sm/6">
                    <input
                      id="allows-pickup"
                      name="allowsPickup"
                      type="checkbox"
                      className={CHECKBOX_CLASS}
                    />
                    {t('admin.inventory.new.pickupLabel')}
                  </label>
                </Field>
              </div>
            </FormSection>
          </div>
        </form>

        <EditorActions
          cancelHref="/admin/inventory"
          form="inventory-location-editor-form"
          submitLabel={t('admin.inventory.new.create')}
        />
      </div>
    );
  };
}
