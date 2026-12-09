import { describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { expectCalledWith, match } from '#/test/helpers/expect.js';
import { fn, mockModule } from '#/test/helpers/mock.js';

await mockModule('#/utils/logger.server.js', {
  default: { error: fn(), info: fn(), warn: fn() },
});

const { jsx } = await import('remix/component/jsx-runtime');
const { default: logger } = await import('#/utils/logger.server.js');
const { renderPluginHtml, renderSlotBlocksHtml } =
  await import('#/core/plugins/html.server.js');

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
    expectCalledWith(
      logger.error,
      match.objectContaining({ pluginId: 'broken' }),
      'Plugin UI failed to render'
    );
  });
});
