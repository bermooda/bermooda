import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { PluginData } from '#/libs/db/schema/index.server.js';
import {
  readPluginData,
  writePluginData,
} from '#/core/plugins/data/index.server.js';

import { db, resetDatabase } from '#/test/helpers/db.js';
import { insertRow } from '#/test/helpers/rows.js';

describe('plugin data helpers', () => {
  beforeEach(resetDatabase);

  describe('readPluginData', () => {
    it('returns the fallback when no row exists', async () => {
      await expect(
        readPluginData('demo-plugin', 'recentEvents', [])
      ).resolves.toEqual([]);
    });

    it('returns the fallback when stored JSON is invalid', async () => {
      await insertRow(PluginData, {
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
    it('stores JSON, replaces it on a second write, per plugin', async () => {
      await writePluginData('demo-plugin', 'recentEvents', [
        { orderId: 'order_1' },
      ]);
      await writePluginData('demo-plugin', 'recentEvents', [
        { orderId: 'order_2' },
      ]);
      await writePluginData('other-plugin', 'recentEvents', 1);

      await expect(
        readPluginData('demo-plugin', 'recentEvents', [])
      ).resolves.toEqual([{ orderId: 'order_2' }]);
      await expect(
        readPluginData('other-plugin', 'recentEvents')
      ).resolves.toBe(1);
      expect((await db.query.pluginData.findMany()).length).toBe(2);
    });
  });
});
