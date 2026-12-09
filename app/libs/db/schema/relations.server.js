// app/libs/db/schema/relations.server.js
// Relations between the tables, for the relational queries
// (`db.query.<table>.findMany({ with: { … } })`). The keys are the camelCase
// table names and the relation names the Prisma schema used.

import { defineRelations } from 'drizzle-orm';

/**
 * @template {ReturnType<typeof import('./tables.server.js').defineTables>} T
 * @param {T} tables
 */
export function defineSchemaRelations(tables) {
  return defineRelations(queryTables(tables), (r) => ({
    user: {
      sessions: r.many.session({ from: r.user.id, to: r.session.userId }),
      accounts: r.many.account({ from: r.user.id, to: r.account.userId }),
      twoFactor: r.one.twoFactor({ from: r.user.id, to: r.twoFactor.userId }),
      posSessions: r.many.posSession({
        from: r.user.id,
        to: r.posSession.staffId,
      }),
    },
    session: {
      user: r.one.user({
        from: r.session.userId,
        to: r.user.id,
        optional: false,
      }),
    },
    account: {
      user: r.one.user({
        from: r.account.userId,
        to: r.user.id,
        optional: false,
      }),
    },
    twoFactor: {
      user: r.one.user({
        from: r.twoFactor.userId,
        to: r.user.id,
        optional: false,
      }),
    },
    customer: {
      sessions: r.many.customerSession({
        from: r.customer.id,
        to: r.customerSession.customerId,
      }),
      accounts: r.many.customerAccount({
        from: r.customer.id,
        to: r.customerAccount.customerId,
      }),
      twoFactor: r.one.customerTwoFactor({
        from: r.customer.id,
        to: r.customerTwoFactor.customerId,
      }),
      addresses: r.many.address({
        from: r.customer.id,
        to: r.address.customerId,
      }),
      carts: r.many.cart({ from: r.customer.id, to: r.cart.customerId }),
      checkouts: r.many.checkoutSession({
        from: r.customer.id,
        to: r.checkoutSession.customerId,
      }),
      orders: r.many.order({ from: r.customer.id, to: r.order.customerId }),
      returns: r.many.return({ from: r.customer.id, to: r.return.customerId }),
      storeCreditLedger: r.many.storeCreditLedger({
        from: r.customer.id,
        to: r.storeCreditLedger.customerId,
      }),
      reviews: r.many.review({ from: r.customer.id, to: r.review.customerId }),
      groupMemberships: r.many.customerGroupMember({
        from: r.customer.id,
        to: r.customerGroupMember.customerId,
      }),
      wishlists: r.many.wishlist({
        from: r.customer.id,
        to: r.wishlist.customerId,
      }),
      backInStockSubscriptions: r.many.backInStockSubscription({
        from: r.customer.id,
        to: r.backInStockSubscription.customerId,
      }),
      giftCards: r.many.giftCard({
        from: r.customer.id,
        to: r.giftCard.customerId,
      }),
      loyaltyTransactions: r.many.loyaltyTransaction({
        from: r.customer.id,
        to: r.loyaltyTransaction.customerId,
      }),
      referralCode: r.one.referralCode({
        from: r.customer.id,
        to: r.referralCode.customerId,
      }),
      referredBy: r.one.referral({
        from: r.customer.id,
        to: r.referral.referredCustomerId,
      }),
      campaignDeliveries: r.many.campaignDelivery({
        from: r.customer.id,
        to: r.campaignDelivery.customerId,
      }),
      subscriptions: r.many.subscription({
        from: r.customer.id,
        to: r.subscription.customerId,
      }),
      companyMemberships: r.many.companyMember({
        from: r.customer.id,
        to: r.companyMember.customerId,
      }),
      quotes: r.many.quote({ from: r.customer.id, to: r.quote.customerId }),
    },
    customerSession: {
      customer: r.one.customer({
        from: r.customerSession.customerId,
        to: r.customer.id,
        optional: false,
      }),
    },
    customerAccount: {
      customer: r.one.customer({
        from: r.customerAccount.customerId,
        to: r.customer.id,
        optional: false,
      }),
    },
    customerTwoFactor: {
      customer: r.one.customer({
        from: r.customerTwoFactor.customerId,
        to: r.customer.id,
        optional: false,
      }),
    },
    address: {
      customer: r.one.customer({
        from: r.address.customerId,
        to: r.customer.id,
        optional: false,
      }),
    },
    product: {
      variants: r.many.productVariant({
        from: r.product.id,
        to: r.productVariant.productId,
      }),
      categories: r.many.productCategory({
        from: r.product.id,
        to: r.productCategory.productId,
      }),
      media: r.many.productMedia({
        from: r.product.id,
        to: r.productMedia.productId,
      }),
      options: r.many.productOption({
        from: r.product.id,
        to: r.productOption.productId,
      }),
      attributes: r.many.productAttribute({
        from: r.product.id,
        to: r.productAttribute.productId,
      }),
      reviews: r.many.review({ from: r.product.id, to: r.review.productId }),
      digitalAssets: r.many.digitalAsset({
        from: r.product.id,
        to: r.digitalAsset.productId,
      }),
      bundleItems: r.many.bundleItem({
        from: r.product.id,
        to: r.bundleItem.bundleProductId,
      }),
      channelProducts: r.many.channelProduct({
        from: r.product.id,
        to: r.channelProduct.productId,
      }),
      collections: r.many.collectionProduct({
        from: r.product.id,
        to: r.collectionProduct.productId,
      }),
      tags: r.many.productTagAssignment({
        from: r.product.id,
        to: r.productTagAssignment.productId,
      }),
      relations: r.many.productRelation({
        from: r.product.id,
        to: r.productRelation.productId,
      }),
      relatedFrom: r.many.productRelation({
        from: r.product.id,
        to: r.productRelation.relatedId,
      }),
    },
    productVariant: {
      product: r.one.product({
        from: r.productVariant.productId,
        to: r.product.id,
        optional: false,
      }),
      taxClass: r.one.taxClass({
        from: r.productVariant.taxClassId,
        to: r.taxClass.id,
      }),
      prices: r.many.variantPrice({
        from: r.productVariant.id,
        to: r.variantPrice.variantId,
      }),
      cartLines: r.many.cartLine({
        from: r.productVariant.id,
        to: r.cartLine.variantId,
      }),
      orderLines: r.many.orderLine({
        from: r.productVariant.id,
        to: r.orderLine.variantId,
      }),
      inventoryLevels: r.many.inventoryLevel({
        from: r.productVariant.id,
        to: r.inventoryLevel.variantId,
      }),
      priceListEntries: r.many.priceListEntry({
        from: r.productVariant.id,
        to: r.priceListEntry.variantId,
      }),
      wishlistItems: r.many.wishlistItem({
        from: r.productVariant.id,
        to: r.wishlistItem.variantId,
      }),
      backInStockSubscriptions: r.many.backInStockSubscription({
        from: r.productVariant.id,
        to: r.backInStockSubscription.variantId,
      }),
      bundleComponents: r.many.bundleItem({
        from: r.productVariant.id,
        to: r.bundleItem.componentVariantId,
      }),
      channelPriceOverrides: r.many.channelPriceOverride({
        from: r.productVariant.id,
        to: r.channelPriceOverride.variantId,
      }),
      optionValues: r.many.variantOptionValue({
        from: r.productVariant.id,
        to: r.variantOptionValue.variantId,
      }),
      subscriptionPlans: r.many.subscriptionPlan({
        from: r.productVariant.id,
        to: r.subscriptionPlan.variantId,
      }),
      quoteLines: r.many.quoteLine({
        from: r.productVariant.id,
        to: r.quoteLine.variantId,
      }),
    },
    variantPrice: {
      variant: r.one.productVariant({
        from: r.variantPrice.variantId,
        to: r.productVariant.id,
        optional: false,
      }),
    },
    productOption: {
      product: r.one.product({
        from: r.productOption.productId,
        to: r.product.id,
        optional: false,
      }),
      values: r.many.productOptionValue({
        from: r.productOption.id,
        to: r.productOptionValue.optionId,
      }),
    },
    productOptionValue: {
      option: r.one.productOption({
        from: r.productOptionValue.optionId,
        to: r.productOption.id,
        optional: false,
      }),
      variants: r.many.variantOptionValue({
        from: r.productOptionValue.id,
        to: r.variantOptionValue.optionValueId,
      }),
    },
    category: {
      parent: r.one.category({ from: r.category.parentId, to: r.category.id }),
      children: r.many.category({
        from: r.category.id,
        to: r.category.parentId,
      }),
      products: r.many.productCategory({
        from: r.category.id,
        to: r.productCategory.categoryId,
      }),
      menuItems: r.many.menuItem({
        from: r.category.id,
        to: r.menuItem.categoryId,
      }),
    },
    productCategory: {
      product: r.one.product({
        from: r.productCategory.productId,
        to: r.product.id,
        optional: false,
      }),
      category: r.one.category({
        from: r.productCategory.categoryId,
        to: r.category.id,
        optional: false,
      }),
    },
    media: {
      productMedia: r.many.productMedia({
        from: r.media.id,
        to: r.productMedia.mediaId,
      }),
    },
    productMedia: {
      product: r.one.product({
        from: r.productMedia.productId,
        to: r.product.id,
        optional: false,
      }),
      media: r.one.media({
        from: r.productMedia.mediaId,
        to: r.media.id,
        optional: false,
      }),
    },
    cart: {
      customer: r.one.customer({ from: r.cart.customerId, to: r.customer.id }),
      salesChannel: r.one.salesChannel({
        from: r.cart.salesChannelId,
        to: r.salesChannel.id,
      }),
      lines: r.many.cartLine({ from: r.cart.id, to: r.cartLine.cartId }),
      checkouts: r.many.checkoutSession({
        from: r.cart.id,
        to: r.checkoutSession.cartId,
      }),
    },
    cartLine: {
      cart: r.one.cart({
        from: r.cartLine.cartId,
        to: r.cart.id,
        optional: false,
      }),
      variant: r.one.productVariant({
        from: r.cartLine.variantId,
        to: r.productVariant.id,
      }),
    },
    checkoutSession: {
      cart: r.one.cart({
        from: r.checkoutSession.cartId,
        to: r.cart.id,
        optional: false,
      }),
      customer: r.one.customer({
        from: r.checkoutSession.customerId,
        to: r.customer.id,
      }),
      salesChannel: r.one.salesChannel({
        from: r.checkoutSession.salesChannelId,
        to: r.salesChannel.id,
      }),
    },
    order: {
      customer: r.one.customer({ from: r.order.customerId, to: r.customer.id }),
      salesChannel: r.one.salesChannel({
        from: r.order.salesChannelId,
        to: r.salesChannel.id,
      }),
      lines: r.many.orderLine({ from: r.order.id, to: r.orderLine.orderId }),
      shipments: r.many.shipment({ from: r.order.id, to: r.shipment.orderId }),
      refunds: r.many.refund({ from: r.order.id, to: r.refund.orderId }),
      returns: r.many.return({ from: r.order.id, to: r.return.orderId }),
      discounts: r.many.orderDiscount({
        from: r.order.id,
        to: r.orderDiscount.orderId,
      }),
      giftCardRedemptions: r.many.giftCardRedemption({
        from: r.order.id,
        to: r.giftCardRedemption.orderId,
      }),
      posOrder: r.one.posOrder({ from: r.order.id, to: r.posOrder.orderId }),
      quote: r.one.quote({ from: r.order.id, to: r.quote.orderId }),
      pickupLocation: r.one.location({
        from: r.order.pickupLocationId,
        to: r.location.id,
      }),
    },
    orderLine: {
      order: r.one.order({
        from: r.orderLine.orderId,
        to: r.order.id,
        optional: false,
      }),
      variant: r.one.productVariant({
        from: r.orderLine.variantId,
        to: r.productVariant.id,
      }),
      shipmentLines: r.many.shipmentLine({
        from: r.orderLine.id,
        to: r.shipmentLine.orderLineId,
      }),
      returnLines: r.many.returnLine({
        from: r.orderLine.id,
        to: r.returnLine.orderLineId,
      }),
    },
    shipment: {
      order: r.one.order({
        from: r.shipment.orderId,
        to: r.order.id,
        optional: false,
      }),
      lines: r.many.shipmentLine({
        from: r.shipment.id,
        to: r.shipmentLine.shipmentId,
      }),
    },
    shipmentLine: {
      shipment: r.one.shipment({
        from: r.shipmentLine.shipmentId,
        to: r.shipment.id,
        optional: false,
      }),
      orderLine: r.one.orderLine({
        from: r.shipmentLine.orderLineId,
        to: r.orderLine.id,
        optional: false,
      }),
    },
    refund: {
      order: r.one.order({
        from: r.refund.orderId,
        to: r.order.id,
        optional: false,
      }),
    },
    discount: {
      orderDiscounts: r.many.orderDiscount({
        from: r.discount.id,
        to: r.orderDiscount.discountId,
      }),
    },
    productAttribute: {
      product: r.one.product({
        from: r.productAttribute.productId,
        to: r.product.id,
        optional: false,
      }),
      values: r.many.productAttributeValue({
        from: r.productAttribute.id,
        to: r.productAttributeValue.attributeId,
      }),
    },
    productAttributeValue: {
      attribute: r.one.productAttribute({
        from: r.productAttributeValue.attributeId,
        to: r.productAttribute.id,
        optional: false,
      }),
    },
    webhookSubscription: {
      deliveries: r.many.webhookDelivery({
        from: r.webhookSubscription.id,
        to: r.webhookDelivery.subscriptionId,
      }),
    },
    webhookDelivery: {
      subscription: r.one.webhookSubscription({
        from: r.webhookDelivery.subscriptionId,
        to: r.webhookSubscription.id,
        optional: false,
      }),
    },
    taxClass: {
      variants: r.many.productVariant({
        from: r.taxClass.id,
        to: r.productVariant.taxClassId,
      }),
    },
    orderDiscount: {
      order: r.one.order({
        from: r.orderDiscount.orderId,
        to: r.order.id,
        optional: false,
      }),
      discount: r.one.discount({
        from: r.orderDiscount.discountId,
        to: r.discount.id,
        optional: false,
      }),
    },
    return: {
      order: r.one.order({
        from: r.return.orderId,
        to: r.order.id,
        optional: false,
      }),
      customer: r.one.customer({
        from: r.return.customerId,
        to: r.customer.id,
      }),
      lines: r.many.returnLine({
        from: r.return.id,
        to: r.returnLine.returnId,
      }),
    },
    returnLine: {
      return: r.one.return({
        from: r.returnLine.returnId,
        to: r.return.id,
        optional: false,
      }),
      orderLine: r.one.orderLine({
        from: r.returnLine.orderLineId,
        to: r.orderLine.id,
        optional: false,
      }),
    },
    storeCreditLedger: {
      customer: r.one.customer({
        from: r.storeCreditLedger.customerId,
        to: r.customer.id,
        optional: false,
      }),
    },
    page: {
      menuItems: r.many.menuItem({ from: r.page.id, to: r.menuItem.pageId }),
    },
    menu: {
      items: r.many.menuItem({ from: r.menu.id, to: r.menuItem.menuId }),
    },
    menuItem: {
      menu: r.one.menu({
        from: r.menuItem.menuId,
        to: r.menu.id,
        optional: false,
      }),
      parent: r.one.menuItem({ from: r.menuItem.parentId, to: r.menuItem.id }),
      children: r.many.menuItem({
        from: r.menuItem.id,
        to: r.menuItem.parentId,
      }),
      page: r.one.page({ from: r.menuItem.pageId, to: r.page.id }),
      category: r.one.category({
        from: r.menuItem.categoryId,
        to: r.category.id,
      }),
    },
    review: {
      product: r.one.product({
        from: r.review.productId,
        to: r.product.id,
        optional: false,
      }),
      customer: r.one.customer({
        from: r.review.customerId,
        to: r.customer.id,
        optional: false,
      }),
    },
    scheduledExport: {
      runs: r.many.exportRun({
        from: r.scheduledExport.id,
        to: r.exportRun.scheduledExportId,
      }),
    },
    exportRun: {
      scheduledExport: r.one.scheduledExport({
        from: r.exportRun.scheduledExportId,
        to: r.scheduledExport.id,
      }),
    },
    location: {
      inventoryLevels: r.many.inventoryLevel({
        from: r.location.id,
        to: r.inventoryLevel.locationId,
      }),
      posSessions: r.many.posSession({
        from: r.location.id,
        to: r.posSession.locationId,
      }),
      pickupOrders: r.many.order({
        from: r.location.id,
        to: r.order.pickupLocationId,
      }),
    },
    inventoryLevel: {
      variant: r.one.productVariant({
        from: r.inventoryLevel.variantId,
        to: r.productVariant.id,
        optional: false,
      }),
      location: r.one.location({
        from: r.inventoryLevel.locationId,
        to: r.location.id,
        optional: false,
      }),
    },
    customerGroup: {
      members: r.many.customerGroupMember({
        from: r.customerGroup.id,
        to: r.customerGroupMember.customerGroupId,
      }),
      priceLists: r.many.priceList({
        from: r.customerGroup.id,
        to: r.priceList.customerGroupId,
      }),
    },
    customerGroupMember: {
      group: r.one.customerGroup({
        from: r.customerGroupMember.customerGroupId,
        to: r.customerGroup.id,
        optional: false,
      }),
      customer: r.one.customer({
        from: r.customerGroupMember.customerId,
        to: r.customer.id,
        optional: false,
      }),
    },
    priceList: {
      customerGroup: r.one.customerGroup({
        from: r.priceList.customerGroupId,
        to: r.customerGroup.id,
      }),
      entries: r.many.priceListEntry({
        from: r.priceList.id,
        to: r.priceListEntry.priceListId,
      }),
    },
    priceListEntry: {
      priceList: r.one.priceList({
        from: r.priceListEntry.priceListId,
        to: r.priceList.id,
        optional: false,
      }),
      variant: r.one.productVariant({
        from: r.priceListEntry.variantId,
        to: r.productVariant.id,
        optional: false,
      }),
    },
    giftCard: {
      customer: r.one.customer({
        from: r.giftCard.customerId,
        to: r.customer.id,
      }),
      redemptions: r.many.giftCardRedemption({
        from: r.giftCard.id,
        to: r.giftCardRedemption.giftCardId,
      }),
    },
    giftCardRedemption: {
      giftCard: r.one.giftCard({
        from: r.giftCardRedemption.giftCardId,
        to: r.giftCard.id,
        optional: false,
      }),
      order: r.one.order({
        from: r.giftCardRedemption.orderId,
        to: r.order.id,
      }),
    },
    wishlist: {
      customer: r.one.customer({
        from: r.wishlist.customerId,
        to: r.customer.id,
        optional: false,
      }),
      items: r.many.wishlistItem({
        from: r.wishlist.id,
        to: r.wishlistItem.wishlistId,
      }),
    },
    wishlistItem: {
      wishlist: r.one.wishlist({
        from: r.wishlistItem.wishlistId,
        to: r.wishlist.id,
        optional: false,
      }),
      variant: r.one.productVariant({
        from: r.wishlistItem.variantId,
        to: r.productVariant.id,
        optional: false,
      }),
    },
    backInStockSubscription: {
      variant: r.one.productVariant({
        from: r.backInStockSubscription.variantId,
        to: r.productVariant.id,
        optional: false,
      }),
      customer: r.one.customer({
        from: r.backInStockSubscription.customerId,
        to: r.customer.id,
      }),
    },
    digitalAsset: {
      product: r.one.product({
        from: r.digitalAsset.productId,
        to: r.product.id,
        optional: false,
      }),
    },
    bundleItem: {
      bundleProduct: r.one.product({
        from: r.bundleItem.bundleProductId,
        to: r.product.id,
        optional: false,
      }),
      componentVariant: r.one.productVariant({
        from: r.bundleItem.componentVariantId,
        to: r.productVariant.id,
        optional: false,
      }),
    },
    loyaltyTransaction: {
      customer: r.one.customer({
        from: r.loyaltyTransaction.customerId,
        to: r.customer.id,
        optional: false,
      }),
    },
    referralCode: {
      customer: r.one.customer({
        from: r.referralCode.customerId,
        to: r.customer.id,
        optional: false,
      }),
      referrals: r.many.referral({
        from: r.referralCode.id,
        to: r.referral.referralCodeId,
      }),
    },
    referral: {
      referralCode: r.one.referralCode({
        from: r.referral.referralCodeId,
        to: r.referralCode.id,
        optional: false,
      }),
      referredCustomer: r.one.customer({
        from: r.referral.referredCustomerId,
        to: r.customer.id,
        optional: false,
      }),
    },
    marketingSegment: {
      campaigns: r.many.marketingCampaign({
        from: r.marketingSegment.id,
        to: r.marketingCampaign.segmentId,
      }),
    },
    marketingCampaign: {
      segment: r.one.marketingSegment({
        from: r.marketingCampaign.segmentId,
        to: r.marketingSegment.id,
        optional: false,
      }),
      deliveries: r.many.campaignDelivery({
        from: r.marketingCampaign.id,
        to: r.campaignDelivery.campaignId,
      }),
    },
    campaignDelivery: {
      campaign: r.one.marketingCampaign({
        from: r.campaignDelivery.campaignId,
        to: r.marketingCampaign.id,
        optional: false,
      }),
      customer: r.one.customer({
        from: r.campaignDelivery.customerId,
        to: r.customer.id,
        optional: false,
      }),
    },
    abandonedCartSequence: {
      sends: r.many.abandonedCartSend({
        from: r.abandonedCartSequence.id,
        to: r.abandonedCartSend.sequenceId,
      }),
    },
    abandonedCartSend: {
      sequence: r.one.abandonedCartSequence({
        from: r.abandonedCartSend.sequenceId,
        to: r.abandonedCartSequence.id,
        optional: false,
      }),
    },
    salesChannel: {
      carts: r.many.cart({
        from: r.salesChannel.id,
        to: r.cart.salesChannelId,
      }),
      checkouts: r.many.checkoutSession({
        from: r.salesChannel.id,
        to: r.checkoutSession.salesChannelId,
      }),
      orders: r.many.order({
        from: r.salesChannel.id,
        to: r.order.salesChannelId,
      }),
      productChannels: r.many.channelProduct({
        from: r.salesChannel.id,
        to: r.channelProduct.channelId,
      }),
      priceOverrides: r.many.channelPriceOverride({
        from: r.salesChannel.id,
        to: r.channelPriceOverride.channelId,
      }),
    },
    channelProduct: {
      channel: r.one.salesChannel({
        from: r.channelProduct.channelId,
        to: r.salesChannel.id,
        optional: false,
      }),
      product: r.one.product({
        from: r.channelProduct.productId,
        to: r.product.id,
        optional: false,
      }),
    },
    channelPriceOverride: {
      channel: r.one.salesChannel({
        from: r.channelPriceOverride.channelId,
        to: r.salesChannel.id,
        optional: false,
      }),
      variant: r.one.productVariant({
        from: r.channelPriceOverride.variantId,
        to: r.productVariant.id,
        optional: false,
      }),
    },
    collection: {
      products: r.many.collectionProduct({
        from: r.collection.id,
        to: r.collectionProduct.collectionId,
      }),
    },
    collectionProduct: {
      collection: r.one.collection({
        from: r.collectionProduct.collectionId,
        to: r.collection.id,
        optional: false,
      }),
      product: r.one.product({
        from: r.collectionProduct.productId,
        to: r.product.id,
        optional: false,
      }),
    },
    productTag: {
      products: r.many.productTagAssignment({
        from: r.productTag.id,
        to: r.productTagAssignment.tagId,
      }),
    },
    productTagAssignment: {
      product: r.one.product({
        from: r.productTagAssignment.productId,
        to: r.product.id,
        optional: false,
      }),
      tag: r.one.productTag({
        from: r.productTagAssignment.tagId,
        to: r.productTag.id,
        optional: false,
      }),
    },
    productRelation: {
      product: r.one.product({
        from: r.productRelation.productId,
        to: r.product.id,
        optional: false,
      }),
      related: r.one.product({
        from: r.productRelation.relatedId,
        to: r.product.id,
        optional: false,
      }),
    },
    variantOptionValue: {
      variant: r.one.productVariant({
        from: r.variantOptionValue.variantId,
        to: r.productVariant.id,
        optional: false,
      }),
      optionValue: r.one.productOptionValue({
        from: r.variantOptionValue.optionValueId,
        to: r.productOptionValue.id,
        optional: false,
      }),
    },
    subscriptionPlan: {
      variant: r.one.productVariant({
        from: r.subscriptionPlan.variantId,
        to: r.productVariant.id,
      }),
      subscriptions: r.many.subscription({
        from: r.subscriptionPlan.id,
        to: r.subscription.planId,
      }),
    },
    subscription: {
      customer: r.one.customer({
        from: r.subscription.customerId,
        to: r.customer.id,
        optional: false,
      }),
      plan: r.one.subscriptionPlan({
        from: r.subscription.planId,
        to: r.subscriptionPlan.id,
        optional: false,
      }),
    },
    posSession: {
      staff: r.one.user({
        from: r.posSession.staffId,
        to: r.user.id,
        optional: false,
      }),
      location: r.one.location({
        from: r.posSession.locationId,
        to: r.location.id,
      }),
      orders: r.many.posOrder({
        from: r.posSession.id,
        to: r.posOrder.posSessionId,
      }),
    },
    posOrder: {
      posSession: r.one.posSession({
        from: r.posOrder.posSessionId,
        to: r.posSession.id,
        optional: false,
      }),
      order: r.one.order({ from: r.posOrder.orderId, to: r.order.id }),
    },
    company: {
      members: r.many.companyMember({
        from: r.company.id,
        to: r.companyMember.companyId,
      }),
      quotes: r.many.quote({ from: r.company.id, to: r.quote.companyId }),
    },
    companyMember: {
      company: r.one.company({
        from: r.companyMember.companyId,
        to: r.company.id,
        optional: false,
      }),
      customer: r.one.customer({
        from: r.companyMember.customerId,
        to: r.customer.id,
        optional: false,
      }),
    },
    quote: {
      company: r.one.company({
        from: r.quote.companyId,
        to: r.company.id,
        optional: false,
      }),
      customer: r.one.customer({ from: r.quote.customerId, to: r.customer.id }),
      order: r.one.order({ from: r.quote.orderId, to: r.order.id }),
      lines: r.many.quoteLine({ from: r.quote.id, to: r.quoteLine.quoteId }),
    },
    quoteLine: {
      quote: r.one.quote({
        from: r.quoteLine.quoteId,
        to: r.quote.id,
        optional: false,
      }),
      variant: r.one.productVariant({
        from: r.quoteLine.variantId,
        to: r.productVariant.id,
        optional: false,
      }),
    },
  }));
}

/**
 * The tables keyed by their query name: `Product` → `product`.
 *
 * @template {Record<string, unknown>} T
 * @param {T} tables
 * @returns {{ [K in keyof T as Uncapitalize<K & string>]: T[K] }}
 */
export function queryTables(tables) {
  return /** @type {any} */ (
    Object.fromEntries(
      Object.entries(tables).map(([name, table]) => [
        name[0].toLowerCase() + name.slice(1),
        table,
      ])
    )
  );
}
