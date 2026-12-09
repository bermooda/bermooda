// app/core/wishlists/index.test.server.js

import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { Wishlist, WishlistItem } from '#/libs/db/schema/index.server.js';

import { db, resetDatabase } from '#/test/helpers/db.js';
import { matching } from '#/test/helpers/expect.js';
import { clearAllMocks, fn, mockModule } from '#/test/helpers/mock.js';
import { insertCustomer, insertVariant } from '#/test/helpers/rows.js';

await mockModule('#/core/catalog/translations.server.js', {
  loadProductTitleMap: fn(),
  loadProductSlugMap: fn(),
});

await mockModule('#/core/customers/index.server.js', {
  getCustomer: fn(),
});

const { containsFilter } = await import('#/libs/db/filters/index.server.js');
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

beforeEach(async () => {
  await resetDatabase();
  clearAllMocks();
  loadProductTitleMap.mockResolvedValue(new Map());
  loadProductSlugMap.mockResolvedValue(new Map());
});

/** A customer with one wishlisted variant (sku SKU-1). */
async function insertWishlistedVariant() {
  const customer = await insertCustomer({ email: 'buyer@example.com' });
  const variant = await insertVariant({ sku: 'SKU-1' });
  const item = await addToWishlist(customer.id, variant.id);
  return { customer, variant, item };
}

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
  it('adds the variant once to the default wishlist', async () => {
    const customer = await insertCustomer();
    const variant = await insertVariant();

    const first = await addToWishlist(customer.id, variant.id);
    const again = await addToWishlist(customer.id, variant.id);

    expect(again?.id).toBe(first?.id);
    expect(await db.$count(Wishlist)).toBe(1);
    expect(await db.$count(WishlistItem)).toBe(1);
  });

  it('throws when variant is missing', async () => {
    await expect(addToWishlist('c1', 'missing')).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });

  it('validates customer when requested', async () => {
    getCustomer.mockResolvedValue(null);

    await expect(
      addToWishlist('missing', 'v1', { validateCustomer: true })
    ).rejects.toMatchObject({ code: 'NOT_FOUND', customerId: 'missing' });
  });
});

describe('removeFromWishlist', () => {
  it('deletes item when present, then reports it missing', async () => {
    const { customer, variant } = await insertWishlistedVariant();

    await removeFromWishlist(customer.id, variant.id);

    expect(await db.$count(WishlistItem)).toBe(0);
    await expect(
      removeFromWishlist(customer.id, variant.id)
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('throws when wishlist is missing', async () => {
    await expect(removeFromWishlist('c1', 'v1')).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });
});

describe('getWishlistedVariantIds', () => {
  it('returns empty array without creating a wishlist', async () => {
    await expect(getWishlistedVariantIds('c1', 'p1')).resolves.toEqual([]);
    expect(await db.$count(Wishlist)).toBe(0);
  });

  it('returns the wishlisted variant ids of a product', async () => {
    const { customer, variant } = await insertWishlistedVariant();
    const sibling = await insertVariant({ productId: variant.productId });
    await addToWishlist(customer.id, sibling.id);
    await addToWishlist(customer.id, (await insertVariant()).id);

    const ids = await getWishlistedVariantIds(customer.id, variant.productId);

    expect(ids.sort()).toEqual([variant.id, sibling.id].sort());
  });
});

describe('listWishlistItems', () => {
  it('returns paginated serialized items of the customer', async () => {
    const { customer } = await insertWishlistedVariant();
    await addToWishlist(
      (await insertCustomer()).id,
      (await insertVariant()).id
    );

    const result = await listWishlistItems({
      customerId: customer.id,
      page: 1,
      limit: 20,
    });
    expect(result.total).toBe(1);
    expect(result.items[0]).toMatchObject({
      variantSku: 'SKU-1',
      customerId: customer.id,
    });
  });
});

describe('listWishlistItemsAdmin', () => {
  it('lists items across customers, searching sku and email', async () => {
    await insertWishlistedVariant();
    const other = await insertCustomer({ email: 'other@example.com' });
    await addToWishlist(other.id, (await insertVariant({ sku: 'HAT' })).id);

    const all = await listWishlistItemsAdmin({ page: 1, limit: 20 });
    const bySku = await listWishlistItemsAdmin({
      page: 1,
      limit: 20,
      q: 'sku',
    });
    const byEmail = await listWishlistItemsAdmin({ q: 'OTHER@' });

    expect(all.total).toBe(2);
    expect(bySku.items.map((item) => item.variantSku)).toEqual(['SKU-1']);
    expect(byEmail.items.map((item) => item.variantSku)).toEqual(['HAT']);
  });
});

describe('getWishlistItem / deleteWishlistItem', () => {
  it('returns the serialized item, then deletes it', async () => {
    const { item } = await insertWishlistedVariant();

    expect((await getWishlistItem(item.id)).id).toBe(item.id);
    await expect(deleteWishlistItem(item.id)).resolves.toEqual({
      deleted: true,
    });
    await expect(getWishlistItem(item.id)).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
    await expect(deleteWishlistItem(item.id)).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });
});

describe('wishlists edge cases', () => {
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

    const { customer, variant } = await insertWishlistedVariant();

    const result = await listWishlistItems({
      customerId: customer.id,
      variantId: variant.id,
    });

    expect(result.items.map((item) => item.productTitle)).toEqual([
      variant.productId.slice(0, 8),
    ]);
  });

  it('listWishlistItemsAdmin parses raw params', async () => {
    expect(await listWishlistItemsAdmin()).toMatchObject({ items: [] });
    expect(await listWishlistItemsAdmin({ variantId: 'v1' })).toMatchObject({
      items: [],
    });
  });

  it('loadWishlistAdminIndexData reads the URL filters with the page size', async () => {
    const result = await loadWishlistAdminIndexData({
      request: new Request('http://shop.test/admin/wishlists?q=shirt&page=2'),
      pageSize: 10,
    });

    expect(result).toMatchObject({ page: 2, limit: 10, total: 0 });
  });

  it('addToWishlist refuses unknown customers', async () => {
    getCustomer.mockResolvedValue(null);
    await expect(
      addToWishlist('c9', 'v1', { validateCustomer: true })
    ).rejects.toMatchObject({ code: 'NOT_FOUND', customerId: 'c9' });
  });
});
