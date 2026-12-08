// app/core/admin/slots/index.server.js
// Admin slot catalog and plugin block resolution for admin views.

import { renderSlotBlocksHtml } from '#/core/plugins/html.server.js';
import { getPluginBlocksForSlot } from '#/core/plugins/index.server.js';

/**
 * Well-known slot names available for plugin blocks in admin views.
 * @type {string[]}
 */
export const ADMIN_SLOT_NAMES = [
  'dashboard.widgets',
  'order.detail',
  'customer.detail',
  'product.editor',
];

/**
 * The plugin blocks of an admin slot as components (`{ pluginId, component }`)
 * for the Remix admin, which renders them with `slotProps` (islands work).
 * Blocks that throw or render nothing with these props are left out (the
 * error is logged), so one plugin cannot break an admin page.
 *
 * @param {string} slotName
 * @param {Record<string, unknown>} [slotProps]
 * @returns {Promise<Array<{ pluginId: string, component: Function }>>}
 */
export async function getAdminSlotBlockComponents(slotName, slotProps = {}) {
  const blocks = await getPluginBlocksForSlot(slotName);
  const rendered = await renderSlotBlocksHtml(blocks, slotProps);
  return blocks.filter((_block, index) => rendered[index].html !== '');
}
