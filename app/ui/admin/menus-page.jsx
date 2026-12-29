// app/ui/admin/menus-page.jsx
// /admin/menus (port of app/routes/admin/menus/index.jsx, same markup and
// classes).

import { Card } from '#/ui/admin/card.jsx';
import { FilterPills } from '#/ui/admin/filter-pills.jsx';
import { PageHeader } from '#/ui/admin/page-header.jsx';
import { SuccessAlert } from '#/ui/admin/public/alert.jsx';
import { MenuItems } from '#/ui/admin/public/menu-items.jsx';
import { sortableLabels } from '#/ui/admin/sortable-labels.js';
import { Toolbar } from '#/ui/admin/toolbar.jsx';
import { getT } from '#/ui/app-context.jsx';
import { Field, Input } from '#/ui/public/form.jsx';
import { PendingButton } from '#/ui/public/pending-button.jsx';

/**
 * @param {import('remix/component').Handle<{
 *   handle: string,
 *   menus: Array<{ handle: string, itemCount: number }>,
 *   menu?: { title?: string, items?: Array<Record<string, unknown>> } | null,
 *   menuHandles: string[],
 *   pages: Array<{ id: string, title: string }>,
 *   categories: Array<{ id: string, title: string }>,
 *   actionData?: { ok?: boolean },
 * }>} handle
 */
export function AdminMenusPage(handle) {
  return () => {
    const t = getT(handle);
    const {
      handle: menuHandle,
      menus,
      menu,
      menuHandles,
      pages,
      categories,
      actionData,
    } = handle.props;

    return (
      <div>
        <PageHeader
          title={t('admin.menus.index.title')}
          subtitle={t('admin.menus.index.subtitle')}
        />

        <Toolbar className="border-border mb-4 rounded-xl border shadow-xs sm:px-4">
          <FilterPills
            options={menuHandles.map((h) => ({
              value: h,
              label: <span className="capitalize">{h}</span>,
              href: `?handle=${h}`,
            }))}
            value={menuHandle}
            ariaLabel={t('admin.menus.index.title')}
          />
        </Toolbar>

        <Card>
          <form method="post" className="space-y-4">
            <input type="hidden" name="handle" value={menuHandle} />

            <Field
              label={t('admin.menus.index.menuTitle')}
              htmlFor="menu-title"
              className="max-w-md"
            >
              <Input
                id="menu-title"
                name="title"
                type="text"
                defaultValue={menu?.title ?? menuHandle}
              />
            </Field>

            <MenuItems
              handle={menuHandle}
              items={menu?.items ?? []}
              pages={pages}
              categories={categories}
              labels={{
                item: t('admin.menus.index.itemLabel'),
                label: t('admin.menus.index.label'),
                customUrl: t('admin.menus.index.customUrl'),
                urlPlaceholder: t('admin.menus.index.urlPlaceholder'),
                linkToPage: t('admin.menus.index.linkToPage'),
                linkToCategory: t('admin.menus.index.linkToCategory'),
                openInNewTab: t('admin.menus.index.openInNewTab'),
                remove: t('admin.menus.index.remove'),
                addItem: t('admin.menus.index.addItem'),
                sortable: sortableLabels(t),
              }}
            />

            <SuccessAlert
              message={actionData?.ok ? t('admin.menus.index.saved') : null}
            />

            <div>
              <PendingButton>{t('admin.menus.index.save')}</PendingButton>
            </div>
          </form>
        </Card>

        {menus.length > 0 ? (
          <p className="text-text-muted mt-4 text-xs">
            {t('admin.menus.index.existingMenus', {
              list: menus.map((m) => `${m.handle} (${m.itemCount})`).join(', '),
            })}
          </p>
        ) : null}
      </div>
    );
  };
}
