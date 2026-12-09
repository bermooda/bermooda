import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { clearAllMocks, fn, mockModule } from '#/test/helpers/mock.js';

const mockPluginData = {
  findUnique: fn(),
  upsert: fn(),
};

await mockModule('#/libs/prisma.server.js', {
  default: {
    pluginData: mockPluginData,
  },
});

const { readPluginData, writePluginData } =
  await import('#/core/plugins/data/index.server.js');

describe('plugin data helpers', () => {
  beforeEach(() => {
    clearAllMocks();
  });

  describe('readPluginData', () => {
    it('returns the fallback when no row exists', async () => {
      mockPluginData.findUnique.mockResolvedValue(null);

      await expect(
        readPluginData('demo-plugin', 'recentEvents', [])
      ).resolves.toEqual([]);
    });

    it('parses stored JSON values', async () => {
      mockPluginData.findUnique.mockResolvedValue({
        pluginId: 'demo-plugin',
        key: 'recentEvents',
        value: JSON.stringify([{ orderId: 'order_1' }]),
      });

      await expect(
        readPluginData('demo-plugin', 'recentEvents', [])
      ).resolves.toEqual([{ orderId: 'order_1' }]);
    });

    it('returns the fallback when stored JSON is invalid', async () => {
      mockPluginData.findUnique.mockResolvedValue({
        pluginId: 'hold-check',
        key: 'holds',
        value: 'not-json',
      });

      await expect(readPluginData('hold-check', 'holds', [])).resolves.toEqual(
        []
      );
    });
  });

  describe('writePluginData', () => {
    it('upserts serialized JSON values', async () => {
      mockPluginData.upsert.mockResolvedValue({});

      await writePluginData('demo-plugin', 'recentEvents', [
        { orderId: 'order_1' },
      ]);

      expect(mockPluginData.upsert).toHaveBeenCalledWith({
        where: {
          pluginId_key: { pluginId: 'demo-plugin', key: 'recentEvents' },
        },
        create: {
          pluginId: 'demo-plugin',
          key: 'recentEvents',
          value: JSON.stringify([{ orderId: 'order_1' }]),
        },
        update: {
          value: JSON.stringify([{ orderId: 'order_1' }]),
        },
      });
    });
  });
});
