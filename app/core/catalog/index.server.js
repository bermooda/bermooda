// app/core/catalog/index.server.js
// Catalog service: product/variant/category CRUD, slug resolution, translations, media.

import {
  getCachedResult,
  invalidateCachePrefix,
} from '#/utils/cache/index.server.js';
import logger from '#/utils/logger.server.js';
import prisma from '#/libs/prisma.server.js';
import { localizeEntity } from '#/core/catalog/locale.server.js';
import {
  getTranslations,
  setTranslation,
  toTranslationMap,
  withTranslations,
} from '#/core/catalog/translations.server.js';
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
  const existing = await prisma.slug.findUnique({ where: { slug } });
  if (
    existing &&
    (existing.entityType !== entityType || existing.entityId !== entityId)
  ) {
    throw new Error('Slug already taken');
  }

  // Upsert by the compound unique (entityType, entityId, locale) — the schema
  // allows only one slug row per entity+locale, so there is nothing to un-canonicalize.
  await prisma.slug.upsert({
    where: { entityType_entityId_locale: { entityType, entityId, locale } },
    create: { entityType, entityId, locale, slug, canonical: true },
    update: { slug, canonical: true },
  });
}

export async function resolveSlug(slug) {
  const row = await prisma.slug.findUnique({ where: { slug } });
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
      if (published === true) where.publishedAt = { not: null };
      if (published === false) where.publishedAt = null;
      if (categoryId) where.categories = { some: { categoryId } };

      const channelWhere = buildChannelPublishedWhere(channelId);
      if (Object.keys(channelWhere).length > 0) {
        where.AND = [...(where.AND ?? []), channelWhere];
      }

      const skip = (page - 1) * limit;

      const [rawProducts, total] = await Promise.all([
        prisma.product.findMany({
          where,
          skip,
          take: limit,
          orderBy: [{ position: 'asc' }, { createdAt: 'desc' }],
          include: {
            variants: {
              orderBy: { position: 'asc' },
              take: 1,
              include: {
                prices: currency ? { where: { currency } } : true,
              },
            },
            media: {
              orderBy: { position: 'asc' },
              take: 1,
              include: { media: true },
            },
          },
        }),
        prisma.product.count({ where }),
      ]);

      if (!locale) {
        const products = await applyChannelPricesToProducts(
          rawProducts,
          channelId,
          currency
        );
        return { products, total };
      }

      const products = await Promise.all(
        rawProducts.map((product) =>
          localizeEntity('product', product.id, locale, product)
        )
      );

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
  const product = await prisma.product.findUnique({
    where: { id },
    include: {
      variants: {
        orderBy: { position: 'asc' },
        include: {
          prices: currency ? { where: { currency } } : true,
        },
      },
      options: {
        orderBy: { position: 'asc' },
        include: {
          values: { orderBy: { position: 'asc' } },
        },
      },
      media: {
        orderBy: { position: 'asc' },
        include: { media: true },
      },
      categories: {
        include: { category: true },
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

  const product = await prisma.product.create({ data: productData });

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

  const product = await prisma.product.update({
    where: { id },
    data: productData,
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
  await prisma.product.delete({ where: { id } });
  await queueEmit('product.deleted', { productId: id });
  invalidateCatalogCache();
  logger.info({ productId: id }, 'product deleted');
}

export async function publishProduct(id) {
  const product = await prisma.product.update({
    where: { id },
    data: { publishedAt: new Date() },
  });
  invalidateCatalogCache();
  return product;
}

export async function unpublishProduct(id) {
  const product = await prisma.product.update({
    where: { id },
    data: { publishedAt: null },
  });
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
      const categories = await prisma.category.findMany({
        where: { parentId: null },
        orderBy: { position: 'asc' },
        include: {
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
        prisma.translation.findMany({
          where: { entityType: 'category', entityId: { in: allIds }, locale },
        }),
        prisma.slug.findMany({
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
  const category = await prisma.category.findUnique({
    where: { id },
    include: {
      children: { orderBy: { position: 'asc' } },
      products: {
        include: { product: true },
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

  const category = await prisma.category.create({ data: categoryData });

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

  const category = await prisma.category.update({
    where: { id },
    data: categoryData,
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
  await prisma.category.delete({ where: { id } });
  invalidateCatalogCache();
}

// ---------------------------------------------------------------------------
// Media
// ---------------------------------------------------------------------------

export async function attachMedia(productId, mediaId, position = 0) {
  const result = await prisma.productMedia.upsert({
    where: { productId_mediaId: { productId, mediaId } },
    create: { productId, mediaId, position },
    update: { position },
  });
  invalidateCatalogCache();
  return result;
}

export async function uploadProductMedia(productId, file) {
  const media = await uploadAndCreateMedia(file);

  const lastMedia = await prisma.productMedia.findFirst({
    where: { productId },
    orderBy: { position: 'desc' },
  });

  await attachMedia(productId, media.id, (lastMedia?.position ?? -1) + 1);
  return media;
}

export async function detachMedia(productId, mediaId) {
  await prisma.productMedia.delete({
    where: { productId_mediaId: { productId, mediaId } },
  });

  const remaining = await prisma.productMedia.count({ where: { mediaId } });
  if (remaining === 0) {
    await deleteMedia(mediaId);
  }

  invalidateCatalogCache();
}

export async function reorderMedia(productId, mediaIds) {
  await prisma.$transaction(
    mediaIds.map((mediaId, index) =>
      prisma.productMedia.update({
        where: { productId_mediaId: { productId, mediaId } },
        data: { position: index },
      })
    )
  );
  invalidateCatalogCache();
}
