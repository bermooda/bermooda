// Storefront product page: data, reviews, wishlist and back-in-stock forms.

import { getCustomerSession } from '#/libs/auth/customer/index.server.js';
import { parsePage } from '#/libs/db/pagination/index.server.js';
import {
  parseSubscribeFromForm,
  subscribeBackInStock,
} from '#/core/back-in-stock/index.server.js';
import { getProductBySlug } from '#/core/catalog/index.server.js';
import { resolveChannelFromRequest } from '#/core/channels/index.server.js';
import {
  createReview,
  getReviewSummary,
  listReviewsForProduct,
} from '#/core/reviews/index.server.js';
import {
  buildBreadcrumbJsonLd,
  buildProductJsonLd,
  buildProductMeta,
} from '#/core/seo/index.server.js';
import { loadStorefrontPageContext } from '#/core/storefront/page-context.server.js';
import { getSlotBlocksMap } from '#/core/themes/index.server.js';
import {
  addToWishlist,
  getWishlistedVariantIds,
  mapWishlistActionError,
  parseWishlistFromForm,
  removeFromWishlist,
} from '#/core/wishlists/index.server.js';

/**
 * Product page with reviews, wishlist state, slot blocks, JSON-LD and meta
 * tags. A 404 response when the product does not exist in this channel.
 *
 * @param {{ request: Request, params: Record<string, string | undefined> }} args
 */
export async function loadProductPage({ request, params }) {
  const { themeId, locale, currency } =
    await loadStorefrontPageContext(request);
  const channel = await resolveChannelFromRequest(request);
  const product = await getProductBySlug(params.slug, {
    locale,
    currency,
    channelId: channel.id,
  });

  if (!product) {
    return new Response('Product not found', { status: 404 });
  }

  const url = new URL(request.url);
  const reviewPage = parsePage(url.searchParams.get('reviewPage'));

  const session = await getCustomerSession(request);
  const customer = session?.user ?? null;
  const wishlistedVariantIds = customer
    ? await getWishlistedVariantIds(customer.id, product.id)
    : [];

  const [{ reviews, total: reviewTotal }, reviewSummary, slotBlocks] =
    await Promise.all([
      listReviewsForProduct(product.id, {
        status: 'approved',
        page: reviewPage,
        limit: 5,
      }),
      getReviewSummary(product.id),
      getSlotBlocksMap(['product.afterDescription', 'product.sidebar']),
    ]);

  const path = `/products/${params.slug}`;
  const category = product.categories?.[0];
  const categoryTitle = category?.title ?? category?.category?.title;
  const categorySlug = category?.slug ?? category?.category?.slug;

  const breadcrumb = buildBreadcrumbJsonLd(
    [
      { name: 'Home', url: '/' },
      ...(categoryTitle && categorySlug
        ? [{ name: categoryTitle, url: `/categories/${categorySlug}` }]
        : []),
      { name: product.title, url: path },
    ],
    request
  );

  const productJsonLd = buildProductJsonLd(product, {
    locale,
    currency,
    request,
    reviewSummary,
  });

  return {
    themeId,
    product,
    locale,
    currency,
    reviews,
    reviewTotal,
    reviewPage,
    reviewSummary,
    customer,
    wishlistedVariantIds,
    path,
    slotBlocks,
    jsonLd: [breadcrumb, productJsonLd],
    metaTags: await buildProductMeta({ product, request, path }),
  };
}

/**
 * Product page forms, by `intent`: `review`, `wishlist-add`,
 * `wishlist-remove` and `back-in-stock`.
 *
 * @param {{ request: Request, params: Record<string, string | undefined> }} args
 */
export async function productPageAction({ request, params }) {
  const formData = await request.formData();
  const intent = formData.get('intent')?.toString();

  if (intent === 'review') {
    const session = await getCustomerSession(request);
    if (!session?.user?.id) {
      return { reviewError: 'Sign in to leave a review.' };
    }

    const { locale, currency } = await loadStorefrontPageContext(request);
    const channel = await resolveChannelFromRequest(request);
    const product = await getProductBySlug(params.slug, {
      locale,
      currency,
      channelId: channel.id,
    });
    if (!product) {
      return { reviewError: 'Product not found.' };
    }

    try {
      await createReview({
        productId: product.id,
        customerId: session.user.id,
        rating: formData.get('rating'),
        title: formData.get('title')?.toString(),
        body: formData.get('body')?.toString(),
      });
      return { reviewOk: true };
    } catch (err) {
      return { reviewError: err.message ?? 'Could not submit review.' };
    }
  }

  if (intent === 'wishlist-add' || intent === 'wishlist-remove') {
    const session = await getCustomerSession(request);
    if (!session?.user?.id) {
      return { wishlistError: 'Sign in to save items to your wishlist.' };
    }

    try {
      const { variantId, intent: wishlistIntent } = parseWishlistFromForm(
        formData,
        { customerId: session.user.id }
      );

      if (wishlistIntent === 'add') {
        await addToWishlist(session.user.id, variantId);
        return { wishlistOk: true, wishlistAdded: true, variantId };
      }

      await removeFromWishlist(session.user.id, variantId);
      return { wishlistOk: true, wishlistAdded: false, variantId };
    } catch (err) {
      return mapWishlistActionError(err);
    }
  }

  if (intent === 'back-in-stock') {
    const session = await getCustomerSession(request);

    try {
      const input = parseSubscribeFromForm(formData, {
        customerId: session?.user?.id ?? null,
      });
      await subscribeBackInStock(input);
      return { backInStockOk: true };
    } catch (err) {
      if (err.code === 'VARIANT_ID_REQUIRED') {
        return { backInStockError: 'Select a variant first.' };
      }
      if (err.code === 'EMAIL_REQUIRED') {
        return { backInStockError: 'Enter your email address.' };
      }
      if (err.code === 'EMAIL_INVALID') {
        return { backInStockError: 'Enter a valid email address.' };
      }
      return { backInStockError: 'Could not subscribe. Try again.' };
    }
  }

  return null;
}
