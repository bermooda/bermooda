// app/ui/admin/sortable-labels.js
// The labels of admin sortable lists: the grip's name from the catalog, and
// the screen reader announcements in English (as @dnd-kit's, which the React
// admin used, were).

/**
 * @param {(key: string) => string} t
 * @returns {import('#/ui/public/sortable.js').SortableLabels}
 */
export function sortableLabels(t) {
  return {
    grip: t('admin.sortable.dragToReorder'),
    grabbed: '{item} picked up, position {position} of {total}',
    moved: '{item} moved to position {position} of {total}',
    dropped: '{item} dropped at position {position} of {total}',
    cancelled: 'Reorder cancelled, {item} returned to position {position}',
  };
}
