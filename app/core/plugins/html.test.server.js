import { describe, expect, it, vi } from 'vitest';

vi.mock('#/utils/logger.server.js', () => ({
  default: { error: vi.fn(), info: vi.fn(), warn: vi.fn() },
}));

import { jsx } from 'remix/component/jsx-runtime';

import logger from '#/utils/logger.server.js';
import {
  renderPluginHtml,
  renderSlotBlocksHtml,
} from '#/core/plugins/html.server.js';

/** @param {{ props: { heading: string, totalOrders: number } }} handle */
function WidgetBlock(handle) {
  return () =>
    jsx('p', {
      children: `${handle.props.heading}: ${handle.props.totalOrders}`,
    });
}

function BrokenBlock() {
  return () => {
    throw new Error('boom');
  };
}

describe('plugin UI as static HTML', () => {
  it('renders slot blocks with the slot props', async () => {
    const blocks = await renderSlotBlocksHtml(
      [{ pluginId: 'demo', component: WidgetBlock }],
      { heading: 'Tracked orders', totalOrders: 42 }
    );

    expect(blocks).toEqual([
      { pluginId: 'demo', html: '<p>Tracked orders: 42</p>' },
    ]);
  });

  it('renders a failing component as nothing and logs it', async () => {
    expect(await renderPluginHtml(BrokenBlock, {}, 'broken')).toBe('');
    expect(logger.error).toHaveBeenCalledWith(
      expect.objectContaining({ pluginId: 'broken' }),
      'Plugin UI failed to render'
    );
  });
});
