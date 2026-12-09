/**
 * Sales channels and channel product/price assignments.
 */

import {
  ChannelPriceOverride,
  ChannelProduct,
  SalesChannel,
} from '#/libs/db/schema/index.server.js';

import { CATALOG, CHANNEL_IDS, PRODUCT_IDS, VARIANT_IDS } from './ids.js';
import { findOneOrThrow, upsert } from './rows.js';

/**
 * @param {import('#/libs/db/client.server.js').Database} db
 */
export async function seedChannels(db) {
  await upsert(db, SalesChannel, {
    where: { handle: 'online' },
    create: {
      id: CHANNEL_IDS.online,
      name: 'Online Store',
      handle: 'online',
      domain: null,
      isDefault: true,
      currency: 'USD',
      locale: 'en',
      active: true,
    },
    update: {
      name: 'Online Store',
      isDefault: true,
      active: true,
    },
  });

  await upsert(db, SalesChannel, {
    where: { handle: 'wholesale' },
    create: {
      id: CHANNEL_IDS.wholesale,
      name: 'Wholesale',
      handle: 'wholesale',
      isDefault: false,
      currency: 'USD',
      locale: 'en',
      active: true,
    },
    update: {
      name: 'Wholesale',
      active: true,
    },
  });

  const online = await findOneOrThrow(db, SalesChannel, {
    where: { handle: 'online' },
  });
  const wholesale = await findOneOrThrow(db, SalesChannel, {
    where: { handle: 'wholesale' },
  });

  for (const item of CATALOG) {
    await upsert(db, ChannelProduct, {
      where: {
        channelId_productId: {
          channelId: online.id,
          productId: item.productId,
        },
      },
      create: {
        id: `seed-cp-online-${item.productId}`,
        channelId: online.id,
        productId: item.productId,
        published: true,
      },
      update: { published: true },
    });
  }

  // Wholesale publishes a subset with price overrides
  const wholesaleProducts = [
    PRODUCT_IDS.bambooSpeaker,
    PRODUCT_IDS.organicTee,
    PRODUCT_IDS.stonewareMugs,
    PRODUCT_IDS.yogaMat,
  ];
  for (const productId of wholesaleProducts) {
    await upsert(db, ChannelProduct, {
      where: {
        channelId_productId: {
          channelId: wholesale.id,
          productId,
        },
      },
      create: {
        id: `seed-cp-ws-${productId}`,
        channelId: wholesale.id,
        productId,
        published: true,
      },
      update: { published: true },
    });
  }

  await upsert(db, ChannelPriceOverride, {
    where: {
      channelId_variantId_currency: {
        channelId: wholesale.id,
        variantId: VARIANT_IDS.bambooSpeaker,
        currency: 'USD',
      },
    },
    create: {
      id: 'seed-cpo-bamboo',
      channelId: wholesale.id,
      variantId: VARIANT_IDS.bambooSpeaker,
      currency: 'USD',
      priceCents: 5900,
    },
    update: { priceCents: 5900 },
  });

  console.log('Seeded sales channels and channel products.');
}
