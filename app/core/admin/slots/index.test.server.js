// app/core/admin/slots/index.test.server.js

import { jsx } from 'remix/component/jsx-runtime';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('#/core/plugins/index.server', () => ({
  getPluginBlocksForSlot: vi.fn(),
}));

import {
  ADMIN_SLOT_NAMES,
  getAdminSlotBlockComponents,
  getAdminSlotBlocks,
  getAdminSlotBlocksMap,
} from '#/core/admin/slots/index.server';
import { getPluginBlocksForSlot } from '#/core/plugins/index.server';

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

describe('getAdminSlotBlocks', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders the blocks of the slot to HTML with the slot props', async () => {
    getPluginBlocksForSlot.mockResolvedValueOnce([
      { pluginId: 'demo-plugin', component: Widget },
    ]);

    const blocks = await getAdminSlotBlocks('dashboard.widgets', {
      totalOrders: 42,
    });

    expect(getPluginBlocksForSlot).toHaveBeenCalledWith('dashboard.widgets');
    expect(blocks).toEqual([
      { pluginId: 'demo-plugin', html: '<p>Orders: 42</p>' },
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

describe('getAdminSlotBlocksMap', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns a slot-keyed map for every requested slot', async () => {
    getPluginBlocksForSlot
      .mockResolvedValueOnce([{ pluginId: 'demo-plugin', component: Widget }])
      .mockResolvedValueOnce([]);

    const slotBlocks = await getAdminSlotBlocksMap(
      ['dashboard.widgets', 'order.detail'],
      { totalOrders: 7 }
    );

    expect(getPluginBlocksForSlot).toHaveBeenCalledTimes(2);
    expect(getPluginBlocksForSlot).toHaveBeenNthCalledWith(
      1,
      'dashboard.widgets'
    );
    expect(getPluginBlocksForSlot).toHaveBeenNthCalledWith(2, 'order.detail');
    expect(slotBlocks).toEqual({
      'dashboard.widgets': [
        { pluginId: 'demo-plugin', html: '<p>Orders: 7</p>' },
      ],
      'order.detail': [],
    });
  });
});
