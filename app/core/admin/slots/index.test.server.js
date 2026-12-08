// app/core/admin/slots/index.test.server.js

import { jsx } from 'remix/component/jsx-runtime';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('#/core/plugins/index.server.js', () => ({
  getPluginBlocksForSlot: vi.fn(),
}));

import {
  ADMIN_SLOT_NAMES,
  getAdminSlotBlockComponents,
} from '#/core/admin/slots/index.server.js';
import { getPluginBlocksForSlot } from '#/core/plugins/index.server.js';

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
    vi.clearAllMocks();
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
