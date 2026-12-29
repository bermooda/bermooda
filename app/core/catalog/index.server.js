// app/core/catalog/index.server.js
// Catalog service: product/variant/category CRUD, slug resolution, translations, media.

import { and, eq } from 'drizzle-orm';

import {
  getCachedResult,
  invalidateCachePrefix,
} from '#/utils/cache/index.server.js';
import logger from '#/utils/logger.server.js';
import { countWhere } from '#/libs/db/count/index.server.js';
import { oneRow, recordNotFound } from '#/libs/db/errors/index.server.js';
import db from '#/libs/db/index.server.js';
import {
  Category,
  Product,
  ProductMedia,
  Slug,
} from '#/libs/db/schema/index.server.js';
import { updateById } from '#/libs/db/update/index.server.js';
import {
  localizeEntities,
  localizeEntity,
} from '#/core/catalog/locale.server.js';
import {
  getTranslations,
  setTranslation,
  toTranslationMap,
  withTranslations,
} from '#/core/catalog/translations.server.js';
import { VARIANT_ORDER } from '#/core/catalog/variant-order.js';
import {
  applyChannelPricesToProducts,
  buildChannelPublishedWhere,
  isProductPublishedOnChannel,
} from '#/core/channels/index.server.js';
import { queueEmit } from '#/core/events/job.server.js';
import {
  deleteMedia,
  uploadAndCreateMedia,
} from '#/core/storage/index.server.js';

export { getTranslations, setTranslation };

function catalogCacheKey(prefix, params) {
  return `${prefix}:${JSON.stringify(params)}`;
}

function invalidateCatalogCache() {
  invalidateCachePrefix('catalog:');
}

// ---------------------------------------------------------------------------
// Slugs
// ---------------------------------------------------------------------------

export async function setSlug(entityType, entityId, locale, slug) {
  // Reject if this slug string is already claimed by a different entity.
  const existing = await db.query.slug.findFirst({ where: { slug } });
  if (
    existing &&
    (existing.entityType !== entityType || existing.entityId !== entityId)
  ) {
    throw new Error('Slug already taken');
  }

  // Upsert by the compound unique (entityType, entityId, locale) — the schema
  // allows only one slug row per entity+locale, so there is nothing to un-canonicalize.
  await db
    .insert(Slug)
    .values({ entityType, entityId, locale, slug, canonical: true })
    .onConflictDoUpdate({
      target: [Slug.entityType, Slug.entityId, Slug.locale],
      set: { slug, canonical: true },
    });
}

export async function resolveSlug(slug) {
  const row = await db.query.slug.findFirst({ where: { slug } });
  if (!row) return null;
  return {
    entityType: row.entityType,
    entityId: row.entityId,
    locale: row.locale,
  };
}

// ---------------------------------------------------------------------------
// Products
// ---------------------------------------------------------------------------

export async function listProducts({
  locale,
  currency,
  categoryId,
  channelId,
  page = 1,
  limit = 20,
  published,
} = {}) {
  return getCachedResult(
    catalogCacheKey('catalog:products', {
      locale,
      currency,
      categoryId,
      channelId,
      page,
      limit,
      published,
    }),
    async () => {
      const where = {};
      if (published === true) where.publishedAt = { isNotNull: true };
      if (published === false) where.publishedAt = { isNull: true };
      if (categoryId) where.categories = { categoryId };

      const channelWhere = buildChannelPublishedWhere(channelId);
      if (Object.keys(channelWhere).length > 0) {
        where.AND = [...(where.AND ?? []), channelWhere];
      }

      const [rawProducts, total] = await Promise.all([
        db.query.product.findMany({
          where,
          offset: (page - 1) * limit,
          limit,
          // The id keeps rows that compare equal on one page.
          orderBy: { position: 'asc', createdAt: 'desc', id: 'asc' },
          with: {
            variants: {
              orderBy: VARIANT_ORDER,
              limit: 1,
              with: {
                prices: currency ? { where: { currency } } : true,
              },
            },
            media: {
              orderBy: { position: 'asc' },
              limit: 1,
              with: { media: true },
            },
          },
        }),
        countWhere('product', where),
      ]);

      if (!locale) {
        const products = await applyChannelPricesToProducts(
          rawProducts,
          channelId,
          currency
        );
        return { products, total };
      }

      const products = await localizeEntities('product', rawProducts, locale);

      return {
        products: await applyChannelPricesToProducts(
          products,
          channelId,
          currency
        ),
        total,
      };
    },
    5 * 60 * 1000
  );
}

export async function getProduct(id, { locale, currency, channelId } = {}) {
  const product = await db.query.product.findFirst({
    where: { id },
    with: {
      variants: {
        orderBy: VARIANT_ORDER,
        with: {
          prices: currency ? { where: { currency } } : true,
        },
      },
      options: {
        orderBy: { position: 'asc' },
        with: {
          values: { orderBy: { position: 'asc' } },
        },
      },
      media: {
        orderBy: { position: 'asc' },
        with: { media: true },
      },
      categories: {
        with: { category: true },
      },
    },
  });

  if (!product) return null;

  if (channelId) {
    const published = await isProductPublishedOnChannel(id, channelId);
    if (!published) return null;
  }

  if (!locale) {
    const [withPrices] = await applyChannelPricesToProducts(
      [product],
      channelId,
      currency
    );
    return withPrices;
  }

  // Category titles and slugs live in translations too (used for breadcrumbs).
  const categories = await Promise.all(
    (product.categories ?? []).map(async (entry) => ({
      ...entry,
      category: await localizeEntity(
        'category',
        entry.categoryId,
        locale,
        entry.category
      ),
    }))
  );
  const localized = await localizeEntity('product', id, locale, {
    ...product,
    categories,
  });
  const [withPrices] = await applyChannelPricesToProducts(
    [localized],
    channelId,
    currency
  );
  return withPrices;
}

export async function getProductBySlug(slug, opts = {}) {
  const resolved = await resolveSlug(slug);
  if (!resolved || resolved.entityType !== 'product') return null;
  return getProduct(resolved.entityId, opts);
}

export async function createProduct(data) {
  const { title, description, locale, prices, ...productData } = data;
  if (prices !== undefined) {
    throw new Error('prices must be set per-variant, not on createProduct');
  }
  // A product's title lives in its translations, so it needs both.
  if (
    typeof locale !== 'string' ||
    !locale.trim() ||
    typeof title !== 'string' ||
    !title.trim()
  ) {
    throw Object.assign(new Error('title and locale are required'), {
      code: 'PRODUCT_INVALID',
      status: 400,
    });
  }

  const [product] = await db.insert(Product).values(productData).returning();

  await setTranslation('product', product.id, locale, 'title', title);
  if (description) {
    await setTranslation(
      'product',
      product.id,
      locale,
      'description',
      description
    );
  }

  await queueEmit('product.created', { productId: product.id });

  logger.info({ productId: product.id }, 'product created');
  invalidateCatalogCache();
  return product;
}

export async function updateProduct(id, data) {
  const { title, description, locale, ...productData } = data;

  const product = await updateById(Product, id, productData, {
    message: 'Product not found',
  });

  if (locale && title !== undefined) {
    await setTranslation('product', id, locale, 'title', title);
  }
  if (locale && description !== undefined) {
    await setTranslation('product', id, locale, 'description', description);
  }

  await queueEmit('product.updated', { productId: product.id });

  invalidateCatalogCache();
  return product;
}

export async function deleteProduct(id) {
  oneRow(
    await db
      .delete(Product)
      .where(eq(Product.id, id))
      .returning({ id: Product.id }),
    'Product not found'
  );
  await queueEmit('product.deleted', { productId: id });
  invalidateCatalogCache();
  logger.info({ productId: id }, 'product deleted');
}

export async function publishProduct(id) {
  const product = await updateById(
    Product,
    id,
    { publishedAt: new Date() },
    { message: 'Product not found' }
  );
  invalidateCatalogCache();
  return product;
}

export async function unpublishProduct(id) {
  const product = await updateById(
    Product,
    id,
    { publishedAt: null },
    { message: 'Product not found' }
  );
  invalidateCatalogCache();
  return product;
}

// ---------------------------------------------------------------------------
// Categories
// ---------------------------------------------------------------------------

export async function listCategories({ locale } = {}) {
  return getCachedResult(
    catalogCacheKey('catalog:categories', { locale }),
    async () => {
      const categories = await db.query.category.findMany({
        where: { parentId: { isNull: true } },
        orderBy: { position: 'asc' },
        with: {
          children: {
            orderBy: { position: 'asc' },
          },
        },
      });

      if (!locale) return categories;

      // Collect all category IDs (parents + children) so we can batch-fetch
      // translations and slugs in just two queries per tier.
      const parentIds = categories.map((c) => c.id);
      const childIds = categories.flatMap((c) => c.children.map((ch) => ch.id));
      const allIds = [...parentIds, ...childIds];

      const [allTranslationRows, allSlugRows] = await Promise.all([
        db.query.translation.findMany({
          where: { entityType: 'category', entityId: { in: allIds }, locale },
        }),
        db.query.slug.findMany({
          where: {
            entityType: 'category',
            entityId: { in: allIds },
            locale,
            canonical: true,
          },
        }),
      ]);

      // Index by entityId for O(1) lookup.
      const translationsByEntity = {};
      for (const row of allTranslationRows) {
        (translationsByEntity[row.entityId] ??= []).push(row);
      }
      const slugByEntity = Object.fromEntries(
        allSlugRows.map((r) => [r.entityId, r.slug])
      );

      return categories.map((cat) => {
        const translatedChildren = cat.children.map((child) => {
          const childTranslations = toTranslationMap(
            translationsByEntity[child.id] ?? []
          );
          return withTranslations(
            { ...child, slug: slugByEntity[child.id] ?? null },
            childTranslations
          );
        });
        const catTranslations = toTranslationMap(
          translationsByEntity[cat.id] ?? []
        );
        return withTranslations(
          {
            ...cat,
            slug: slugByEntity[cat.id] ?? null,
            children: translatedChildren,
          },
          catTranslations
        );
      });
    },
    5 * 60 * 1000
  );
}

export async function getCategory(id, { locale } = {}) {
  const category = await db.query.category.findFirst({
    where: { id },
    with: {
      children: { orderBy: { position: 'asc' } },
      products: {
        with: { product: true },
        orderBy: { position: 'asc' },
      },
    },
  });

  if (!category) return null;
  if (!locale) return category;

  return localizeEntity('category', id, locale, category);
}

export async function getCategoryBySlug(slug, opts = {}) {
  const resolved = await resolveSlug(slug);
  if (!resolved || resolved.entityType !== 'category') return null;
  return getCategory(resolved.entityId, opts);
}

/**
 * Resolve display title for category create/update.
 * Admin UI and seed use `title`; older callers may pass `name`.
 *
 * @param {{ title?: string, name?: string }} data
 * @returns {string|undefined}
 */
function resolveCategoryTitle(data) {
  if (data.title !== undefined) return data.title;
  if (data.name !== undefined) return data.name;
  return undefined;
}

export async function createCategory(data) {
  const {
    name: _name,
    title: _title,
    locale,
    slug: slugValue,
    ...categoryData
  } = data;
  const displayTitle = resolveCategoryTitle(data);

  const [category] = await db.insert(Category).values(categoryData).returning();

  if (locale && displayTitle) {
    // Persist as `title` to match admin UI / seed / storefront.
    await setTranslation(
      'category',
      category.id,
      locale,
      'title',
      displayTitle
    );
  }
  if (locale && slugValue) {
    await setSlug('category', category.id, locale, slugValue);
  }

  logger.info({ categoryId: category.id }, 'category created');
  invalidateCatalogCache();
  return category;
}

export async function updateCategory(id, data) {
  const {
    name: _name,
    title: _title,
    locale,
    slug: slugValue,
    ...categoryData
  } = data;
  const displayTitle = resolveCategoryTitle(data);

  const category = await updateById(Category, id, categoryData, {
    message: 'Category not found',
  });

  if (locale && displayTitle !== undefined) {
    await setTranslation('category', id, locale, 'title', displayTitle);
  }
  if (locale && slugValue) {
    await setSlug('category', id, locale, slugValue);
  }

  invalidateCatalogCache();
  return category;
}

export async function deleteCategory(id) {
  oneRow(
    await db
      .delete(Category)
      .where(eq(Category.id, id))
      .returning({ id: Category.id }),
    'Category not found'
  );
  invalidateCatalogCache();
}

// ---------------------------------------------------------------------------
// Media
// ---------------------------------------------------------------------------

export async function attachMedia(productId, mediaId, position = 0) {
  const [result] = await db
    .insert(ProductMedia)
    .values({ productId, mediaId, position })
    .onConflictDoUpdate({
      target: [ProductMedia.productId, ProductMedia.mediaId],
      set: { position },
    })
    .returning();
  invalidateCatalogCache();
  return result;
}

export async function uploadProductMedia(productId, file) {
  if (!(await db.$count(Product, eq(Product.id, productId)))) {
    throw recordNotFound('Product not found');
  }
  const media = await uploadAndCreateMedia(file);

  try {
    const lastMedia = await db.query.productMedia.findFirst({
      where: { productId },
      orderBy: { position: 'desc' },
    });
    await attachMedia(productId, media.id, (lastMedia?.position ?? -1) + 1);
  } catch (err) {
    await deleteMedia(media.id).catch((cleanupError) => {
      logger.error(
        { err: cleanupError, mediaId: media.id },
        'uploadProductMedia: could not remove the unattached media'
      );
    });
    throw err;
  }
  return media;
}

export async function detachMedia(productId, mediaId) {
  oneRow(
    await db
      .delete(ProductMedia)
      .where(
        and(
          eq(ProductMedia.productId, productId),
          eq(ProductMedia.mediaId, mediaId)
        )
      )
      .returning({ id: ProductMedia.id }),
    'Product media not found'
  );

  const remaining = await db.$count(
    ProductMedia,
    eq(ProductMedia.mediaId, mediaId)
  );
  if (remaining === 0) {
    try {
      await deleteMedia(mediaId);
    } catch (err) {
      // Something else shows it (the social sharing image): the file stays.
      if (err?.code !== 'MEDIA_IN_USE') throw err;
    }
  }

  invalidateCatalogCache();
}

export async function reorderMedia(productId, mediaIds) {
  await db.transaction(async (tx) => {
    for (const [index, mediaId] of mediaIds.entries()) {
      oneRow(
        await tx
          .update(ProductMedia)
          .set({ position: index })
          .where(
            and(
              eq(ProductMedia.productId, productId),
              eq(ProductMedia.mediaId, mediaId)
            )
          )
          .returning({ id: ProductMedia.id }),
        'Product media not found'
      );
    }
  });
  invalidateCatalogCache();
}
