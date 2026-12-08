// app/ui/admin/format.js
// Date formats of the admin lists (the React pages' local helpers).

/**
 * A short date (`Dec 8, 2026`), or `—` without a value.
 *
 * @param {string | Date | null | undefined} value
 */
export function formatShortDate(value) {
  if (!value) return '—';
  return new Date(value).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

/**
 * A date and time (`Dec 8, 2026, 3:04 PM`).
 *
 * @param {string | Date} value
 */
export function formatDateTime(value) {
  return new Date(value).toLocaleString('en', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}
