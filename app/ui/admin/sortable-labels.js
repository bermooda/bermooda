// app/ui/admin/sortable-labels.js
// The labels of admin sortable lists: the grip's name and the screen reader
// announcements.

/**
 * @param {(key: string, params?: Record<string, string | number>) => string} t
 * @returns {import('#/ui/public/sortable.js').SortableLabels}
 */
export function sortableLabels(t) {
  return {
    grip: t('admin.sortable.dragToReorder'),
    grabbed: t('admin.sortable.grabbed'),
    moved: t('admin.sortable.moved'),
    dropped: t('admin.sortable.dropped'),
    cancelled: t('admin.sortable.cancelled'),
  };
}
