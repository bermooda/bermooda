// app/core/plugins/html.server.js
// Plugin UI (`remix/component`, contract 2) rendered to static HTML: for the
// admin pages still on React, which cannot render it (no islands: the HTML
// gets no behavior), and as the Remix admin's check that a plugin page or
// block renders before the page includes it.

import { jsx } from 'remix/component/jsx-runtime';
import { renderToString } from 'remix/component/server';

import logger from '#/utils/logger.server.js';

/**
 * Renders a plugin component with `props` to HTML. A component that throws
 * renders nothing (logged), so one plugin cannot break an admin page.
 *
 * @param {Function} Component
 * @param {Record<string, unknown>} props
 * @param {string} pluginId for the log
 * @returns {Promise<string>}
 */
export async function renderPluginHtml(Component, props, pluginId) {
  try {
    return await renderToString(jsx(Component, props));
  } catch (err) {
    logger.error({ err, pluginId }, 'Plugin UI failed to render');
    return '';
  }
}

/**
 * Renders slot blocks to HTML for the React admin's `SlotBlocks`.
 *
 * @param {{ pluginId: string, component: Function }[]} blocks
 * @param {Record<string, unknown>} slotProps
 * @returns {Promise<{ pluginId: string, html: string }[]>}
 */
export async function renderSlotBlocksHtml(blocks, slotProps) {
  return Promise.all(
    blocks.map(async ({ pluginId, component }) => ({
      pluginId,
      html: await renderPluginHtml(component, slotProps, pluginId),
    }))
  );
}
