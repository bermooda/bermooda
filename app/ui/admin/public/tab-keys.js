// app/ui/admin/public/tab-keys.js
// Arrow keys for the admin's own tab bars (`PanelTabs`, `LocaleTabs`), whose
// panels are server-rendered outside the island. The kit's `Tabs` bring their
// own.

/**
 * The index the pressed key moves to, or -1 when the key moves nothing.
 *
 * @param {string} key
 * @param {number} index the selected tab
 * @param {number} count
 */
export function nextTabIndex(key, index, count) {
  if (key === 'ArrowRight') return (index + 1) % count;
  if (key === 'ArrowLeft') return (index - 1 + count) % count;
  if (key === 'Home') return 0;
  if (key === 'End') return count - 1;
  return -1;
}

/**
 * Keydown handler of a `role="tablist"`: selects and focuses another tab.
 *
 * @param {KeyboardEvent} event
 */
export function moveTab(event) {
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  const list = /** @type {HTMLElement} */ (event.currentTarget);
  const tabs = /** @type {HTMLElement[]} */ ([
    ...list.querySelectorAll('[role="tab"]'),
  ]);
  const index = tabs.indexOf(/** @type {HTMLElement} */ (event.target));
  if (index === -1) return;
  const next = nextTabIndex(event.key, index, tabs.length);
  if (next === -1) return;
  event.preventDefault();
  tabs[next].click();
  tabs[next].focus();
}
