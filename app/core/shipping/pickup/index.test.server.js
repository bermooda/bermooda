import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { clearAllMocks, fn, mockModule } from '#/test/helpers/mock.js';

const prismaMock = {
  location: {
    findMany: fn(),
  },
  inventoryLevel: {
    findMany: fn(),
  },
  productVariant: {
    findMany: fn(),
  },
};

await mockModule('#/libs/prisma.server.js', {
  default: prismaMock,
});

const { pickupProvider } =
  await import('#/core/shipping/pickup/index.server.js');

describe('pickupProvider.getQuotes', () => {
  beforeEach(() => {
    clearAllMocks();
  });

  it('returns pickup options for locations with stock', async () => {
    prismaMock.location.findMany.mockResolvedValue([
      {
        id: 'loc_1',
        name: 'Downtown Store',
        addressJson: JSON.stringify({
          line1: '1 Main St',
          city: 'Sydney',
          state: 'NSW',
          postalCode: '2000',
        }),
      },
    ]);

    prismaMock.productVariant.findMany.mockResolvedValue([
      { id: 'var_1', inventoryTracked: true },
    ]);
    prismaMock.inventoryLevel.findMany.mockResolvedValue([
      {
        variantId: 'var_1',
        quantity: 5,
        variant: { inventoryTracked: true },
      },
    ]);

    const cart = {
      lines: [{ variantId: 'var_1', quantity: 2 }],
    };

    const quotes = await pickupProvider.getQuotes({ cart });

    expect(quotes).toHaveLength(1);
    expect(quotes[0].id).toBe('pickup:loc_1');
    expect(quotes[0].providerId).toBe('pickup');
    expect(quotes[0].priceCents).toBe(0);
    expect(quotes[0].pickupLocationId).toBe('loc_1');
  });

  it('skips locations without sufficient stock', async () => {
    prismaMock.location.findMany.mockResolvedValue([
      { id: 'loc_1', name: 'Empty Store', addressJson: null },
    ]);

    prismaMock.productVariant.findMany.mockResolvedValue([
      { id: 'var_1', inventoryTracked: true },
    ]);
    prismaMock.inventoryLevel.findMany.mockResolvedValue([
      {
        variantId: 'var_1',
        quantity: 0,
        variant: { inventoryTracked: true },
      },
    ]);

    const quotes = await pickupProvider.getQuotes({
      cart: { lines: [{ variantId: 'var_1', quantity: 1 }] },
    });

    expect(quotes).toHaveLength(0);
  });

  it('skips locations when tracked variants have no inventory record', async () => {
    prismaMock.location.findMany.mockResolvedValue([
      { id: 'loc_1', name: 'No Stock Record', addressJson: null },
    ]);

    prismaMock.productVariant.findMany.mockResolvedValue([
      { id: 'var_1', inventoryTracked: true },
    ]);
    prismaMock.inventoryLevel.findMany.mockResolvedValue([]);

    const quotes = await pickupProvider.getQuotes({
      cart: { lines: [{ variantId: 'var_1', quantity: 1 }] },
    });

    expect(quotes).toHaveLength(0);
  });
});
