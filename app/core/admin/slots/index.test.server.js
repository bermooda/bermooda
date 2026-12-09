// app/core/admin/slots/index.test.server.js

import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { clearAllMocks, fn, mockModule } from '#/test/helpers/mock.js';

await mockModule('#/core/plugins/index.server.js', {
  getPluginBlocksForSlot: fn(),
});

const { jsx } = await import('remix/component/jsx-runtime');
const { ADMIN_SLOT_NAMES, getAdminSlotBlockComponents } =
  await import('#/core/admin/slots/index.server.js');
const { getPluginBlocksForSlot } =
  await import('#/core/plugins/index.server.js');

/** A plugin block (`remix/component`). */
function Widget(handle) {
  return () => jsx('p', { children: `Orders: ${handle.props.totalOrders}` });
}

describe('ADMIN_SLOT_NAMES', () => {
  it('includes the initial admin slot catalog', () => {
    expect(ADMIN_SLOT_NAMES).toEqual([
      'dashboard.widgets',
      'order.detail',
      'customer.detail',
      'product.editor',
    ]);
  });
});

describe('getAdminSlotBlockComponents', () => {
  beforeEach(() => {
    clearAllMocks();
  });

  it('returns the components of the blocks that render with the slot props', async () => {
    function Broken() {
      return () => {
        throw new Error('boom');
      };
    }
    function Empty() {
      return () => null;
    }
    getPluginBlocksForSlot.mockResolvedValueOnce([
      { pluginId: 'demo-plugin', component: Widget },
      { pluginId: 'broken-plugin', component: Broken },
      { pluginId: 'empty-plugin', component: Empty },
    ]);

    const blocks = await getAdminSlotBlockComponents('dashboard.widgets', {
      totalOrders: 42,
    });

    expect(blocks).toEqual([{ pluginId: 'demo-plugin', component: Widget }]);
  });
});
