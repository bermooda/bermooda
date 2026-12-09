// app/core/wishlists/index.test.server.js

import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { matching } from '#/test/helpers/expect.js';
import { clearAllMocks, fn, mockModule } from '#/test/helpers/mock.js';

await mockModule('#/libs/prisma.server.js', {
  default: {
    wishlist: {
      findFirst: fn(),
      create: fn(),
    },
    wishlistItem: {
      upsert: fn(),
      deleteMany: fn(),
      delete: fn(),
      findUnique: fn(),
      findMany: fn(),
      count: fn(),
    },
    productVariant: { findUnique: fn() },
  },
});

await mockModule('#/core/catalog/translations.server.js', {
  loadProductTitleMap: fn(),
  loadProductSlugMap: fn(),
});

await mockModule('#/core/customers/index.server.js', {
  getCustomer: fn(),
});

const { default: prisma } = await import('#/libs/prisma.server.js');
const { containsFilter } =
  await import('#/libs/prisma/filters/index.server.js');
const { loadProductSlugMap, loadProductTitleMap } =
  await import('#/core/catalog/translations.server.js');
const { getCustomer } = await import('#/core/customers/index.server.js');
const {
  addToWishlist,
  buildWishlistItemWhere,
  deleteWishlistItem,
  getWishlistItem,
  getWishlistedVariantIds,
  loadWishlistAdminIndexData,
  listWishlistItems,
  listWishlistItemsAdmin,
  mapWishlistActionError,
  parseDeleteWishlistItemFromForm,
  parseWishlistAdminListParams,
  parseWishlistFromForm,
  parseWishlistListParams,
  parseWishlistMutationFromJson,
  parseWishlistMutationInput,
  removeFromWishlist,
  serializeWishlistItem,
} = await import('#/core/wishlists/index.server.js');

beforeEach(() => {
  clearAllMocks();
  loadProductTitleMap.mockResolvedValue(new Map());
  loadProductSlugMap.mockResolvedValue(new Map());
});

describe('parseWishlistListParams', () => {
  it('parses pagination and filters', () => {
    const params = parseWishlistListParams(
      new URLSearchParams('page=2&limit=10&customerId=c1&variantId=v1&q=sku')
    );
    expect(params).toEqual({
      page: 2,
      limit: 10,
      customerId: 'c1',
      variantId: 'v1',
      q: 'sku',
    });
  });

  it('requires customerId', () => {
    expect(() => parseWishlistListParams({})).toThrow('customerId is required');
  });
});

describe('parseWishlistAdminListParams', () => {
  it('parses optional filters without requiring customerId', () => {
    expect(parseWishlistAdminListParams({ page: '1', q: 'shop' })).toEqual({
      page: 1,
      limit: 20,
      q: 'shop',
    });
  });
});

describe('buildWishlistItemWhere', () => {
  it('filters by customer and variant', () => {
    expect(
      buildWishlistItemWhere({ customerId: 'c1', variantId: 'v1' })
    ).toEqual({
      variantId: 'v1',
      wishlist: { customerId: 'c1' },
    });
  });

  it('searches by email or sku', () => {
    expect(buildWishlistItemWhere({ q: 'shop@example.com' })).toEqual({
      OR: [
        { variant: { sku: containsFilter('shop@example.com') } },
        {
          wishlist: {
            customer: { email: containsFilter('shop@example.com') },
          },
        },
      ],
    });
  });
});

describe('parseWishlistMutationInput', () => {
  it('normalizes mutation payload', () => {
    expect(
      parseWishlistMutationInput({
        customerId: ' c1 ',
        variantId: ' v1 ',
        intent: 'remove',
      })
    ).toEqual({
      customerId: 'c1',
      variantId: 'v1',
      intent: 'remove',
    });
  });

  it('requires customerId', () => {
    expect(() =>
      parseWishlistMutationInput({ variantId: 'v1', intent: 'add' })
    ).toThrow('customerId is required');
  });

  it('requires variantId', () => {
    expect(() =>
      parseWishlistMutationInput({ customerId: 'c1', intent: 'add' })
    ).toThrow('variantId is required');
  });
});

describe('parseWishlistFromForm', () => {
  it('reads storefront add intent', () => {
    const formData = new FormData();
    formData.set('intent', 'wishlist-add');
    formData.set('variantId', 'v1');

    expect(parseWishlistFromForm(formData, { customerId: 'c1' })).toEqual({
      customerId: 'c1',
      variantId: 'v1',
      intent: 'add',
    });
  });

  it('reads account remove intent', () => {
    const formData = new FormData();
    formData.set('intent', 'remove');
    formData.set('variantId', 'v1');

    expect(parseWishlistFromForm(formData, { customerId: 'c1' })).toEqual({
      customerId: 'c1',
      variantId: 'v1',
      intent: 'remove',
    });
  });
});

describe('parseWishlistMutationFromJson', () => {
  it('parses admin JSON body', () => {
    expect(
      parseWishlistMutationFromJson({
        customerId: 'c1',
        variantId: 'v1',
        intent: 'remove',
      })
    ).toEqual({
      customerId: 'c1',
      variantId: 'v1',
      intent: 'remove',
    });
  });
});

describe('mapWishlistActionError', () => {
  it('maps product-page wishlist errors', () => {
    expect(
      mapWishlistActionError(
        Object.assign(new Error('variant required'), {
          code: 'VARIANT_ID_REQUIRED',
        })
      )
    ).toEqual({ wishlistError: 'Select a variant first.' });
  });

  it('maps account wishlist errors', () => {
    expect(
      mapWishlistActionError(
        Object.assign(new Error('unknown'), {
          code: 'INVALID_WISHLIST_ACTION',
        }),
        { style: 'account' }
      )
    ).toEqual({ ok: false, error: 'Unknown action.' });
  });
});

describe('parseDeleteWishlistItemFromForm', () => {
  it('parses delete intent', () => {
    const formData = new FormData();
    formData.set('intent', 'delete');
    formData.set('id', 'wi-1');

    expect(parseDeleteWishlistItemFromForm(formData)).toEqual({ id: 'wi-1' });
  });
});

describe('serializeWishlistItem', () => {
  it('serializes item with ISO dates and customer', () => {
    const createdAt = new Date('2026-01-01T00:00:00.000Z');
    expect(
      serializeWishlistItem(
        {
          id: 'wi-1',
          wishlistId: 'w1',
          variantId: 'v1',
          createdAt,
          variant: { sku: 'SKU-1', productId: 'p1' },
          wishlist: {
            customerId: 'c1',
            customer: { id: 'c1', name: 'Buyer', email: 'buyer@example.com' },
          },
        },
        {
          productTitle: 'Tee',
          productSlug: 'tee-shirt',
          imageUrl: 'https://cdn.example/tee.jpg',
        }
      )
    ).toEqual({
      id: 'wi-1',
      wishlistId: 'w1',
      variantId: 'v1',
      createdAt: '2026-01-01T00:00:00.000Z',
      variantSku: 'SKU-1',
      productId: 'p1',
      productTitle: 'Tee',
      productSlug: 'tee-shirt',
      imageUrl: 'https://cdn.example/tee.jpg',
      customerId: 'c1',
      customer: { id: 'c1', name: 'Buyer', email: 'buyer@example.com' },
    });
  });
});

describe('addToWishlist', () => {
  it('upserts item after variant validation', async () => {
    prisma.productVariant.findUnique.mockResolvedValue({ id: 'v1' });
    prisma.wishlist.findFirst.mockResolvedValue({ id: 'w1' });
    prisma.wishlistItem.upsert.mockResolvedValue({ id: 'wi1' });

    await addToWishlist('c1', 'v1');
    expect(prisma.wishlistItem.upsert).toHaveBeenCalled();
  });

  it('throws when variant is missing', async () => {
    prisma.productVariant.findUnique.mockResolvedValue(null);

    await expect(addToWishlist('c1', 'missing')).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });

  it('validates customer when requested', async () => {
    getCustomer.mockResolvedValue(null);

    await expect(
      addToWishlist('missing', 'v1', { validateCustomer: true })
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});

describe('removeFromWishlist', () => {
  it('deletes item when present', async () => {
    prisma.wishlist.findFirst.mockResolvedValue({ id: 'w1' });
    prisma.wishlistItem.deleteMany.mockResolvedValue({ count: 1 });

    await removeFromWishlist('c1', 'v1');
    expect(prisma.wishlistItem.deleteMany).toHaveBeenCalled();
  });

  it('throws when wishlist is missing', async () => {
    prisma.wishlist.findFirst.mockResolvedValue(null);

    await expect(removeFromWishlist('c1', 'v1')).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });

  it('throws when item is missing', async () => {
    prisma.wishlist.findFirst.mockResolvedValue({ id: 'w1' });
    prisma.wishlistItem.deleteMany.mockResolvedValue({ count: 0 });

    await expect(removeFromWishlist('c1', 'v1')).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });
});

describe('getWishlistedVariantIds', () => {
  it('returns empty array without creating a wishlist', async () => {
    prisma.wishlist.findFirst.mockResolvedValue(null);

    await expect(getWishlistedVariantIds('c1', 'p1')).resolves.toEqual([]);
    expect(prisma.wishlist.create).not.toHaveBeenCalled();
  });

  it('returns variant ids for an existing wishlist', async () => {
    prisma.wishlist.findFirst.mockResolvedValue({ id: 'w1' });
    prisma.wishlistItem.findMany.mockResolvedValue([
      { variantId: 'v1' },
      { variantId: 'v2' },
    ]);

    await expect(getWishlistedVariantIds('c1', 'p1')).resolves.toEqual([
      'v1',
      'v2',
    ]);
  });
});

describe('listWishlistItems', () => {
  it('returns paginated serialized items', async () => {
    prisma.wishlistItem.findMany.mockResolvedValue([
      {
        id: 'wi-1',
        wishlistId: 'w1',
        variantId: 'v1',
        createdAt: new Date('2026-01-01T00:00:00.000Z'),
        variant: { sku: 'SKU-1', productId: 'p1' },
        wishlist: {
          customerId: 'c1',
          customer: { id: 'c1', name: null, email: 'buyer@example.com' },
        },
      },
    ]);
    prisma.wishlistItem.count.mockResolvedValue(1);

    const result = await listWishlistItems({
      customerId: 'c1',
      page: 1,
      limit: 20,
    });
    expect(result.total).toBe(1);
    expect(result.items[0].variantSku).toBe('SKU-1');
  });
});

describe('listWishlistItemsAdmin', () => {
  it('lists items across customers', async () => {
    prisma.wishlistItem.findMany.mockResolvedValue([]);
    prisma.wishlistItem.count.mockResolvedValue(0);

    const result = await listWishlistItemsAdmin({
      page: 1,
      limit: 20,
      q: 'sku',
    });
    expect(result.total).toBe(0);
    expect(prisma.wishlistItem.findMany).toHaveBeenCalled();
  });
});

describe('getWishlistItem', () => {
  it('returns serialized item', async () => {
    prisma.wishlistItem.findUnique.mockResolvedValue({
      id: 'wi-1',
      wishlistId: 'w1',
      variantId: 'v1',
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      variant: { sku: 'SKU-1', productId: 'p1' },
      wishlist: {
        customerId: 'c1',
        customer: { id: 'c1', name: null, email: 'buyer@example.com' },
      },
    });

    const item = await getWishlistItem('wi-1');
    expect(item.id).toBe('wi-1');
  });

  it('throws when item is missing', async () => {
    prisma.wishlistItem.findUnique.mockResolvedValue(null);

    await expect(getWishlistItem('missing')).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });
});

describe('deleteWishlistItem', () => {
  it('deletes existing item', async () => {
    prisma.wishlistItem.findUnique.mockResolvedValue({ id: 'wi-1' });
    prisma.wishlistItem.delete.mockResolvedValue({ id: 'wi-1' });

    await expect(deleteWishlistItem('wi-1')).resolves.toEqual({
      deleted: true,
    });
  });
});

describe('wishlists edge cases', () => {
  beforeEach(() => {
    prisma.wishlistItem.findMany.mockReset();
    prisma.wishlistItem.count.mockReset();
    loadProductTitleMap.mockResolvedValue(new Map());
    loadProductSlugMap.mockResolvedValue(new Map());
  });

  it('list params keep the variant and search filters', () => {
    expect(
      parseWishlistListParams({ customerId: 'c1', variantId: ' v1 ', q: ' x ' })
    ).toMatchObject({ customerId: 'c1', variantId: 'v1', q: 'x' });
    expect(
      parseWishlistAdminListParams({ customerId: ' c1 ', variantId: 'v1' })
    ).toMatchObject({ customerId: 'c1', variantId: 'v1' });
    expect(buildWishlistItemWhere({ q: '  ' })).toEqual({});
    expect(buildWishlistItemWhere()).toEqual({});
  });

  it('defaults the intent to add and rejects unknown intents', () => {
    expect(
      parseWishlistMutationInput({ customerId: 'c1', variantId: 'v1' }).intent
    ).toBe('add');
    expect(() =>
      parseWishlistMutationInput({
        customerId: 'c1',
        variantId: 'v1',
        intent: 'explode',
      })
    ).toThrow(matching({ code: 'INVALID_WISHLIST_ACTION' }));
  });

  it('maps unknown errors per style', () => {
    expect(mapWishlistActionError(new Error('boom'))).toEqual({
      wishlistError: 'Could not update wishlist. Try again.',
    });
    expect(
      mapWishlistActionError(new Error('boom'), { style: 'account' })
    ).toEqual({ ok: false, error: 'boom' });
    expect(
      mapWishlistActionError(
        Object.assign(new Error(), { message: undefined }),
        {
          style: 'account',
        }
      )
    ).toEqual({ ok: false, error: 'Could not update wishlist.' });
    expect(
      mapWishlistActionError(
        Object.assign(new Error('x'), { code: 'INVALID_WISHLIST_ACTION' })
      )
    ).toEqual({ wishlistError: 'Could not update wishlist. Try again.' });
  });

  it('parseDeleteWishlistItemFromForm checks the intent and id', () => {
    const form = new FormData();
    form.set('intent', 'remove');
    expect(() => parseDeleteWishlistItemFromForm(form)).toThrow(
      matching({ code: 'INVALID_WISHLIST_ACTION' })
    );
    form.set('intent', 'delete');
    expect(() => parseDeleteWishlistItemFromForm(form)).toThrow(
      matching({ code: 'WISHLIST_ITEM_ID_REQUIRED' })
    );
  });

  it('serializeWishlistItem falls back field by field', () => {
    expect(
      serializeWishlistItem({
        id: 'i1',
        wishlistId: 'w1',
        variantId: 'v1',
        createdAt: '2026-01-01',
        variant: { productId: 'product-123456', product: { media: [] } },
        wishlist: { customerId: 'c1', customer: { id: 'c1' } },
      })
    ).toEqual({
      id: 'i1',
      wishlistId: 'w1',
      variantId: 'v1',
      createdAt: '2026-01-01',
      variantSku: null,
      productId: 'product-123456',
      productTitle: 'product-',
      productSlug: null,
      imageUrl: null,
      customerId: 'c1',
      customer: { id: 'c1', name: null, email: null },
    });
    expect(
      serializeWishlistItem({
        id: 'i2',
        productTitle: 'Stored',
        productSlug: 'stored',
        imageUrl: '/i.png',
      })
    ).toMatchObject({
      productTitle: 'Stored',
      productSlug: 'stored',
      imageUrl: '/i.png',
      productId: null,
      customerId: null,
      customer: undefined,
    });
    expect(serializeWishlistItem({ id: 'i3' }).productTitle).toBe(null);
    expect(
      serializeWishlistItem({
        id: 'i4',
        variant: {
          product: { media: [{ storageKey: 'a.png', url: '/a.png' }] },
        },
      }).imageUrl
    ).not.toBe(null);
  });

  it('listWishlistItems parses raw params and requires a customer', async () => {
    await expect(listWishlistItems({})).rejects.toMatchObject({
      code: 'CUSTOMER_ID_REQUIRED',
    });
    await expect(listWishlistItems({ page: 1 })).rejects.toMatchObject({
      code: 'CUSTOMER_ID_REQUIRED',
    });

    prisma.wishlistItem.findMany.mockResolvedValue([
      { id: 'i1', variant: { productId: 'p-12345678' } },
      { id: 'i2', variant: null },
    ]);
    prisma.wishlistItem.count.mockResolvedValue(2);

    const result = await listWishlistItems({
      customerId: 'c1',
      variantId: 'v1',
    });

    expect(result.items.map((item) => item.productTitle)).toEqual([
      'p-123456',
      null,
    ]);
  });

  it('listWishlistItemsAdmin parses raw params', async () => {
    prisma.wishlistItem.findMany.mockResolvedValue([]);
    prisma.wishlistItem.count.mockResolvedValue(0);

    expect(await listWishlistItemsAdmin()).toMatchObject({ items: [] });
    expect(await listWishlistItemsAdmin({ variantId: 'v1' })).toMatchObject({
      items: [],
    });
  });

  it('loadWishlistAdminIndexData reads the URL filters with the page size', async () => {
    prisma.wishlistItem.findMany.mockResolvedValue([]);
    prisma.wishlistItem.count.mockResolvedValue(0);

    const result = await loadWishlistAdminIndexData({
      request: new Request('http://shop.test/admin/wishlists?q=shirt&page=2'),
      pageSize: 10,
    });

    expect(result).toMatchObject({ page: 2, limit: 10 });
    const [args] = prisma.wishlistItem.findMany.mock.calls[0].arguments;
    expect(args.take).toBe(10);
    expect(args.where.OR).toHaveLength(2);
  });

  it('addToWishlist reuses the default wishlist and refuses unknown customers', async () => {
    prisma.productVariant.findUnique.mockResolvedValue({ id: 'v1' });
    prisma.wishlist.findFirst.mockResolvedValue({ id: 'w1' });
    prisma.wishlistItem.upsert.mockResolvedValue({ id: 'i1' });

    await addToWishlist('c1', 'v1');
    expect(prisma.wishlist.create).toHaveBeenCalledTimes(0);

    getCustomer.mockResolvedValue(null);
    await expect(
      addToWishlist('c9', 'v1', { validateCustomer: true })
    ).rejects.toMatchObject({ code: 'NOT_FOUND', customerId: 'c9' });
  });
});
