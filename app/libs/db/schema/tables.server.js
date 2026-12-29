// app/libs/db/schema/tables.server.js
// The database tables, written once for both dialects. `defineTables(k)`
// receives a dialect kit (`./sqlite.server.js` or `./postgres.server.js`)
// that maps these column kinds onto SQLite or Postgres types; drizzle-kit
// reads each dialect's module to generate its migrations (`npm run
// db:generate`). Table, column, index and foreign key names are the ones the
// Prisma schema created, so existing databases match without a migration.

import { sql } from 'drizzle-orm';

/** @import { DialectKit } from './kit.server.js' */

const now = () => new Date();

/**
 * @param {DialectKit} k
 */
export function defineTables(k) {
  const { table, index, uniqueIndex, foreignKey } = k;

  /** A required boolean with a default. */
  const flag = (/** @type {boolean} */ value) =>
    k
      .boolean()
      .notNull()
      .default(value ? sql`true` : sql`false`);
  /** Set on insert (Prisma's `@default(now())`). */
  const createdAt = () =>
    k
      .datetime()
      .notNull()
      .default(sql`CURRENT_TIMESTAMP`)
      .$defaultFn(now);
  /** Set on insert and on every update (Prisma's `@updatedAt`). */
  const updatedAt = () => k.datetime().notNull().$defaultFn(now).$onUpdate(now);

  // ─── Admin / staff auth ───
  const User = table(
    'User',
    {
      id: k.id(),
      email: k.text().notNull(),
      emailVerified: flag(false),
      name: k.text(),
      image: k.text(),
      twoFactorEnabled: flag(false),
      role: k.role().notNull().default('staff'),
      createdAt: createdAt(),
      updatedAt: updatedAt(),
    },
    (t) => [
      uniqueIndex('User_email_key').on(t.email),
      index('User_email_idx').on(t.email),
    ]
  );
  const Session = table(
    'Session',
    {
      id: k.id(),
      token: k.text().notNull(),
      userId: k.text().notNull(),
      expiresAt: k.datetime().notNull(),
      ipAddress: k.text(),
      userAgent: k.text(),
      createdAt: createdAt(),
      updatedAt: updatedAt(),
    },
    (t) => [
      uniqueIndex('Session_token_key').on(t.token),
      index('Session_userId_token_idx').on(t.userId, t.token),
      foreignKey({
        name: 'Session_userId_fkey',
        columns: [t.userId],
        foreignColumns: [User.id],
      })
        .onDelete('cascade')
        .onUpdate('cascade'),
    ]
  );
  const Account = table(
    'Account',
    {
      id: k.id(),
      accountId: k.text().notNull(),
      providerId: k.text().notNull(),
      userId: k.text().notNull(),
      accessToken: k.text(),
      refreshToken: k.text(),
      accessTokenExpiresAt: k.datetime(),
      refreshTokenExpiresAt: k.datetime(),
      scope: k.text(),
      idToken: k.text(),
      password: k.text(),
      createdAt: createdAt(),
      updatedAt: updatedAt(),
    },
    (t) => [
      index('Account_userId_idx').on(t.userId),
      uniqueIndex('Account_providerId_accountId_key').on(
        t.providerId,
        t.accountId
      ),
      foreignKey({
        name: 'Account_userId_fkey',
        columns: [t.userId],
        foreignColumns: [User.id],
      })
        .onDelete('cascade')
        .onUpdate('cascade'),
    ]
  );
  const Verification = table(
    'Verification',
    {
      id: k.id(),
      identifier: k.text().notNull(),
      value: k.text().notNull(),
      expiresAt: k.datetime().notNull(),
      createdAt: createdAt(),
      updatedAt: updatedAt(),
    },
    (t) => [index('Verification_identifier_idx').on(t.identifier)]
  );
  const TwoFactor = table(
    'TwoFactor',
    {
      id: k.id(),
      userId: k.text().notNull(),
      secret: k.text().notNull(),
      backupCodes: k.text().notNull(),
      verified: flag(true),
      failedVerificationCount: k.integer().notNull().default(0),
      lockedUntil: k.datetime(),
      createdAt: createdAt(),
      updatedAt: updatedAt(),
    },
    (t) => [
      uniqueIndex('TwoFactor_userId_key').on(t.userId),
      index('TwoFactor_userId_idx').on(t.userId),
      foreignKey({
        name: 'TwoFactor_userId_fkey',
        columns: [t.userId],
        foreignColumns: [User.id],
      })
        .onDelete('cascade')
        .onUpdate('cascade'),
    ]
  );

  // ─── Customer auth ───
  const Customer = table(
    'Customer',
    {
      id: k.id(),
      email: k.text().notNull(),
      emailVerified: flag(false),
      name: k.text(),
      image: k.text(),
      phone: k.text(),
      preferredLocale: k.text(),
      consentJson: k.text(),
      erasedAt: k.datetime(),
      twoFactorEnabled: flag(false),
      createdAt: createdAt(),
      updatedAt: updatedAt(),
    },
    (t) => [
      uniqueIndex('Customer_email_key').on(t.email),
      index('Customer_email_idx').on(t.email),
    ]
  );
  const CustomerSession = table(
    'CustomerSession',
    {
      id: k.id(),
      token: k.text().notNull(),
      customerId: k.text().notNull(),
      expiresAt: k.datetime().notNull(),
      ipAddress: k.text(),
      userAgent: k.text(),
      createdAt: createdAt(),
      updatedAt: updatedAt(),
    },
    (t) => [
      uniqueIndex('CustomerSession_token_key').on(t.token),
      index('CustomerSession_customerId_token_idx').on(t.customerId, t.token),
      foreignKey({
        name: 'CustomerSession_customerId_fkey',
        columns: [t.customerId],
        foreignColumns: [Customer.id],
      })
        .onDelete('cascade')
        .onUpdate('cascade'),
    ]
  );
  const CustomerAccount = table(
    'CustomerAccount',
    {
      id: k.id(),
      accountId: k.text().notNull(),
      providerId: k.text().notNull(),
      customerId: k.text().notNull(),
      accessToken: k.text(),
      refreshToken: k.text(),
      accessTokenExpiresAt: k.datetime(),
      refreshTokenExpiresAt: k.datetime(),
      scope: k.text(),
      idToken: k.text(),
      password: k.text(),
      createdAt: createdAt(),
      updatedAt: updatedAt(),
    },
    (t) => [
      index('CustomerAccount_customerId_idx').on(t.customerId),
      uniqueIndex('CustomerAccount_providerId_accountId_key').on(
        t.providerId,
        t.accountId
      ),
      foreignKey({
        name: 'CustomerAccount_customerId_fkey',
        columns: [t.customerId],
        foreignColumns: [Customer.id],
      })
        .onDelete('cascade')
        .onUpdate('cascade'),
    ]
  );
  const CustomerVerification = table(
    'CustomerVerification',
    {
      id: k.id(),
      identifier: k.text().notNull(),
      value: k.text().notNull(),
      expiresAt: k.datetime().notNull(),
      createdAt: createdAt(),
      updatedAt: updatedAt(),
    },
    (t) => [index('CustomerVerification_identifier_idx').on(t.identifier)]
  );
  const CustomerTwoFactor = table(
    'CustomerTwoFactor',
    {
      id: k.id(),
      customerId: k.text().notNull(),
      secret: k.text().notNull(),
      backupCodes: k.text().notNull(),
      createdAt: createdAt(),
      updatedAt: updatedAt(),
    },
    (t) => [
      uniqueIndex('CustomerTwoFactor_customerId_key').on(t.customerId),
      index('CustomerTwoFactor_customerId_idx').on(t.customerId),
      foreignKey({
        name: 'CustomerTwoFactor_customerId_fkey',
        columns: [t.customerId],
        foreignColumns: [Customer.id],
      })
        .onDelete('cascade')
        .onUpdate('cascade'),
    ]
  );
  const Address = table(
    'Address',
    {
      id: k.id(),
      customerId: k.text().notNull(),
      firstName: k.text().notNull(),
      lastName: k.text().notNull(),
      company: k.text(),
      line1: k.text().notNull(),
      line2: k.text(),
      city: k.text().notNull(),
      state: k.text(),
      postalCode: k.text(),
      country: k.text().notNull(),
      phone: k.text(),
      isDefault: flag(false),
      createdAt: createdAt(),
      updatedAt: updatedAt(),
    },
    (t) => [
      index('Address_customerId_idx').on(t.customerId),
      foreignKey({
        name: 'Address_customerId_fkey',
        columns: [t.customerId],
        foreignColumns: [Customer.id],
      })
        .onDelete('cascade')
        .onUpdate('cascade'),
    ]
  );

  // ─── Catalog ───
  const Product = table('Product', {
    id: k.id(),
    productType: k.text().notNull().default('physical'),
    publishedAt: k.datetime(),
    position: k.integer().notNull().default(0),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  });
  const ProductVariant = table(
    'ProductVariant',
    {
      id: k.id(),
      productId: k.text().notNull(),
      sku: k.text(),
      inventoryCount: k.integer().notNull().default(0),
      inventoryTracked: flag(true),
      taxClassId: k.text(),
      position: k.integer().notNull().default(0),
      createdAt: createdAt(),
      updatedAt: updatedAt(),
    },
    (t) => [
      index('ProductVariant_productId_idx').on(t.productId),
      index('ProductVariant_sku_idx').on(t.sku),
      index('ProductVariant_taxClassId_idx').on(t.taxClassId),
      foreignKey({
        name: 'ProductVariant_productId_fkey',
        columns: [t.productId],
        foreignColumns: [Product.id],
      })
        .onDelete('cascade')
        .onUpdate('cascade'),
      foreignKey({
        name: 'ProductVariant_taxClassId_fkey',
        columns: [t.taxClassId],
        foreignColumns: [TaxClass.id],
      })
        .onDelete('set null')
        .onUpdate('cascade'),
    ]
  );
  const VariantPrice = table(
    'VariantPrice',
    {
      id: k.id(),
      variantId: k.text().notNull(),
      currency: k.text().notNull(),
      priceCents: k.integer().notNull(),
      comparePriceCents: k.integer(),
      createdAt: createdAt(),
      updatedAt: updatedAt(),
    },
    (t) => [
      index('VariantPrice_variantId_idx').on(t.variantId),
      uniqueIndex('VariantPrice_variantId_currency_key').on(
        t.variantId,
        t.currency
      ),
      foreignKey({
        name: 'VariantPrice_variantId_fkey',
        columns: [t.variantId],
        foreignColumns: [ProductVariant.id],
      })
        .onDelete('cascade')
        .onUpdate('cascade'),
    ]
  );
  const ProductOption = table(
    'ProductOption',
    {
      id: k.id(),
      productId: k.text().notNull(),
      name: k.text().notNull(),
      position: k.integer().notNull().default(0),
      createdAt: createdAt(),
      updatedAt: updatedAt(),
    },
    (t) => [
      index('ProductOption_productId_idx').on(t.productId),
      foreignKey({
        name: 'ProductOption_productId_fkey',
        columns: [t.productId],
        foreignColumns: [Product.id],
      })
        .onDelete('cascade')
        .onUpdate('cascade'),
    ]
  );
  const ProductOptionValue = table(
    'ProductOptionValue',
    {
      id: k.id(),
      optionId: k.text().notNull(),
      value: k.text().notNull(),
      position: k.integer().notNull().default(0),
      createdAt: createdAt(),
      updatedAt: updatedAt(),
    },
    (t) => [
      index('ProductOptionValue_optionId_idx').on(t.optionId),
      foreignKey({
        name: 'ProductOptionValue_optionId_fkey',
        columns: [t.optionId],
        foreignColumns: [ProductOption.id],
      })
        .onDelete('cascade')
        .onUpdate('cascade'),
    ]
  );
  const Category = table(
    'Category',
    {
      id: k.id(),
      parentId: k.text(),
      position: k.integer().notNull().default(0),
      createdAt: createdAt(),
      updatedAt: updatedAt(),
    },
    (t) => [
      index('Category_parentId_idx').on(t.parentId),
      foreignKey({
        name: 'Category_parentId_fkey',
        columns: [t.parentId],
        foreignColumns: [t.id],
      })
        .onDelete('set null')
        .onUpdate('cascade'),
    ]
  );
  const ProductCategory = table(
    'ProductCategory',
    {
      id: k.id(),
      productId: k.text().notNull(),
      categoryId: k.text().notNull(),
      position: k.integer().notNull().default(0),
      createdAt: createdAt(),
    },
    (t) => [
      index('ProductCategory_categoryId_idx').on(t.categoryId),
      uniqueIndex('ProductCategory_productId_categoryId_key').on(
        t.productId,
        t.categoryId
      ),
      foreignKey({
        name: 'ProductCategory_productId_fkey',
        columns: [t.productId],
        foreignColumns: [Product.id],
      })
        .onDelete('cascade')
        .onUpdate('cascade'),
      foreignKey({
        name: 'ProductCategory_categoryId_fkey',
        columns: [t.categoryId],
        foreignColumns: [Category.id],
      })
        .onDelete('cascade')
        .onUpdate('cascade'),
    ]
  );
  const Media = table('Media', {
    id: k.id(),
    storageKey: k.text().notNull(),
    url: k.text().notNull(),
    mimeType: k.text().notNull(),
    width: k.integer(),
    height: k.integer(),
    variantsJson: k.text(),
    altText: k.text(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  });
  const ProductMedia = table(
    'ProductMedia',
    {
      id: k.id(),
      productId: k.text().notNull(),
      mediaId: k.text().notNull(),
      position: k.integer().notNull().default(0),
      createdAt: createdAt(),
    },
    (t) => [
      index('ProductMedia_mediaId_idx').on(t.mediaId),
      uniqueIndex('ProductMedia_productId_mediaId_key').on(
        t.productId,
        t.mediaId
      ),
      foreignKey({
        name: 'ProductMedia_productId_fkey',
        columns: [t.productId],
        foreignColumns: [Product.id],
      })
        .onDelete('cascade')
        .onUpdate('cascade'),
      foreignKey({
        name: 'ProductMedia_mediaId_fkey',
        columns: [t.mediaId],
        foreignColumns: [Media.id],
      })
        .onDelete('cascade')
        .onUpdate('cascade'),
    ]
  );

  // ─── Cart + Checkout + Orders ───
  const Cart = table(
    'Cart',
    {
      id: k.id(),
      customerId: k.text(),
      salesChannelId: k.text(),
      token: k.text().notNull(),
      currency: k.text().notNull().default('USD'),
      lockedAt: k.datetime(),
      expiresAt: k.datetime(),
      createdAt: createdAt(),
      updatedAt: updatedAt(),
    },
    (t) => [
      uniqueIndex('Cart_token_key').on(t.token),
      index('Cart_customerId_idx').on(t.customerId),
      index('Cart_salesChannelId_idx').on(t.salesChannelId),
      index('Cart_token_idx').on(t.token),
      foreignKey({
        name: 'Cart_customerId_fkey',
        columns: [t.customerId],
        foreignColumns: [Customer.id],
      })
        .onDelete('set null')
        .onUpdate('cascade'),
      foreignKey({
        name: 'Cart_salesChannelId_fkey',
        columns: [t.salesChannelId],
        foreignColumns: [SalesChannel.id],
      })
        .onDelete('set null')
        .onUpdate('cascade'),
    ]
  );
  const CartLine = table(
    'CartLine',
    {
      id: k.id(),
      cartId: k.text().notNull(),
      variantId: k.text(),
      quantity: k.integer().notNull(),
      priceCentsSnapshot: k.integer().notNull(),
      titleSnapshot: k.text().notNull(),
      createdAt: createdAt(),
      updatedAt: updatedAt(),
    },
    (t) => [
      index('CartLine_cartId_idx').on(t.cartId),
      foreignKey({
        name: 'CartLine_cartId_fkey',
        columns: [t.cartId],
        foreignColumns: [Cart.id],
      })
        .onDelete('cascade')
        .onUpdate('cascade'),
      foreignKey({
        name: 'CartLine_variantId_fkey',
        columns: [t.variantId],
        foreignColumns: [ProductVariant.id],
      })
        .onDelete('set null')
        .onUpdate('cascade'),
    ]
  );
  const CheckoutSession = table(
    'CheckoutSession',
    {
      id: k.id(),
      cartId: k.text().notNull(),
      customerId: k.text(),
      salesChannelId: k.text(),
      email: k.text(),
      step: k.text().notNull().default('address'),
      shippingAddressJson: k.text(),
      billingAddressJson: k.text(),
      shippingOptionJson: k.text(),
      paymentIntentId: k.text(),
      paymentProvider: k.text(),
      couponCode: k.text(),
      giftCardCode: k.text(),
      storeCreditCents: k.integer().notNull().default(0),
      loyaltyPointsCents: k.integer().notNull().default(0),
      vatId: k.text(),
      taxExempt: flag(false),
      expiresAt: k.datetime(),
      createdAt: createdAt(),
      updatedAt: updatedAt(),
    },
    (t) => [
      index('CheckoutSession_cartId_idx').on(t.cartId),
      index('CheckoutSession_customerId_idx').on(t.customerId),
      foreignKey({
        name: 'CheckoutSession_cartId_fkey',
        columns: [t.cartId],
        foreignColumns: [Cart.id],
      })
        .onDelete('restrict')
        .onUpdate('cascade'),
      foreignKey({
        name: 'CheckoutSession_customerId_fkey',
        columns: [t.customerId],
        foreignColumns: [Customer.id],
      })
        .onDelete('set null')
        .onUpdate('cascade'),
      foreignKey({
        name: 'CheckoutSession_salesChannelId_fkey',
        columns: [t.salesChannelId],
        foreignColumns: [SalesChannel.id],
      })
        .onDelete('set null')
        .onUpdate('cascade'),
    ]
  );
  const Order = table(
    'Order',
    {
      id: k.id(),
      orderNumber: k.text().notNull(),
      customerId: k.text(),
      salesChannelId: k.text(),
      email: k.text().notNull(),
      status: k.text().notNull().default('pending'),
      currency: k.text().notNull(),
      subtotalCents: k.integer().notNull(),
      shippingCents: k.integer().notNull().default(0),
      taxCents: k.integer().notNull().default(0),
      discountCents: k.integer().notNull().default(0),
      storeCreditCents: k.integer().notNull().default(0),
      giftCardCents: k.integer().notNull().default(0),
      loyaltyPointsCents: k.integer().notNull().default(0),
      totalCents: k.integer().notNull(),
      shippingAddressJson: k.text().notNull(),
      billingAddressJson: k.text(),
      paymentProvider: k.text(),
      paymentIntentId: k.text(),
      couponCode: k.text(),
      vatId: k.text(),
      taxExempt: flag(false),
      notes: k.text(),
      createdAt: createdAt(),
      updatedAt: updatedAt(),
      pickupLocationId: k.text(),
      // The checkout that placed the order: one order per checkout. Null for
      // orders that did not come from one, or from before the column.
      checkoutSessionId: k.text(),
    },
    (t) => [
      uniqueIndex('Order_orderNumber_key').on(t.orderNumber),
      uniqueIndex('Order_checkoutSessionId_key').on(t.checkoutSessionId),
      index('Order_customerId_idx').on(t.customerId),
      index('Order_pickupLocationId_idx').on(t.pickupLocationId),
      index('Order_salesChannelId_idx').on(t.salesChannelId),
      index('Order_orderNumber_idx').on(t.orderNumber),
      index('Order_status_idx').on(t.status),
      foreignKey({
        name: 'Order_customerId_fkey',
        columns: [t.customerId],
        foreignColumns: [Customer.id],
      })
        .onDelete('set null')
        .onUpdate('cascade'),
      foreignKey({
        name: 'Order_salesChannelId_fkey',
        columns: [t.salesChannelId],
        foreignColumns: [SalesChannel.id],
      })
        .onDelete('set null')
        .onUpdate('cascade'),
      foreignKey({
        name: 'Order_pickupLocationId_fkey',
        columns: [t.pickupLocationId],
        foreignColumns: [Location.id],
      })
        .onDelete('set null')
        .onUpdate('cascade'),
    ]
  );
  const OrderLine = table(
    'OrderLine',
    {
      id: k.id(),
      orderId: k.text().notNull(),
      variantId: k.text(),
      title: k.text().notNull(),
      sku: k.text(),
      quantity: k.integer().notNull(),
      fulfilledQuantity: k.integer().notNull().default(0),
      returnedQuantity: k.integer().notNull().default(0),
      priceCents: k.integer().notNull(),
      totalCents: k.integer().notNull(),
      createdAt: createdAt(),
    },
    (t) => [
      index('OrderLine_orderId_idx').on(t.orderId),
      foreignKey({
        name: 'OrderLine_orderId_fkey',
        columns: [t.orderId],
        foreignColumns: [Order.id],
      })
        .onDelete('cascade')
        .onUpdate('cascade'),
      foreignKey({
        name: 'OrderLine_variantId_fkey',
        columns: [t.variantId],
        foreignColumns: [ProductVariant.id],
      })
        .onDelete('set null')
        .onUpdate('cascade'),
    ]
  );
  const Shipment = table(
    'Shipment',
    {
      id: k.id(),
      orderId: k.text().notNull(),
      status: k.text().notNull().default('pending'),
      carrier: k.text(),
      trackingNumber: k.text(),
      trackingUrl: k.text(),
      shippedAt: k.datetime(),
      deliveredAt: k.datetime(),
      createdAt: createdAt(),
      updatedAt: updatedAt(),
    },
    (t) => [
      index('Shipment_orderId_idx').on(t.orderId),
      foreignKey({
        name: 'Shipment_orderId_fkey',
        columns: [t.orderId],
        foreignColumns: [Order.id],
      })
        .onDelete('cascade')
        .onUpdate('cascade'),
    ]
  );
  const ShipmentLine = table(
    'ShipmentLine',
    {
      id: k.id(),
      shipmentId: k.text().notNull(),
      orderLineId: k.text().notNull(),
      quantity: k.integer().notNull(),
      createdAt: createdAt(),
    },
    (t) => [
      index('ShipmentLine_shipmentId_idx').on(t.shipmentId),
      index('ShipmentLine_orderLineId_idx').on(t.orderLineId),
      foreignKey({
        name: 'ShipmentLine_shipmentId_fkey',
        columns: [t.shipmentId],
        foreignColumns: [Shipment.id],
      })
        .onDelete('cascade')
        .onUpdate('cascade'),
      foreignKey({
        name: 'ShipmentLine_orderLineId_fkey',
        columns: [t.orderLineId],
        foreignColumns: [OrderLine.id],
      })
        .onDelete('restrict')
        .onUpdate('cascade'),
    ]
  );
  const Refund = table(
    'Refund',
    {
      id: k.id(),
      orderId: k.text().notNull(),
      amountCents: k.integer().notNull(),
      reason: k.text(),
      status: k.text().notNull().default('pending'),
      providerRefundId: k.text(),
      createdAt: createdAt(),
      updatedAt: updatedAt(),
    },
    (t) => [
      index('Refund_orderId_idx').on(t.orderId),
      foreignKey({
        name: 'Refund_orderId_fkey',
        columns: [t.orderId],
        foreignColumns: [Order.id],
      })
        .onDelete('cascade')
        .onUpdate('cascade'),
    ]
  );

  // ─── Misc ───
  const Discount = table(
    'Discount',
    {
      id: k.id(),
      code: k.text().notNull(),
      title: k.text(),
      type: k.text().notNull(),
      value: k.integer().notNull(),
      appliesTo: k.text().notNull().default('order'),
      minSubtotalCents: k.integer(),
      minQuantity: k.integer(),
      maxUsesCount: k.integer(),
      usedCount: k.integer().notNull().default(0),
      currency: k.text(),
      startsAt: k.datetime(),
      expiresAt: k.datetime(),
      automatic: flag(false),
      stackable: flag(false),
      priority: k.integer().notNull().default(0),
      customerGroupId: k.text(),
      rulesJson: k.text(),
      active: flag(true),
      createdAt: createdAt(),
      updatedAt: updatedAt(),
    },
    (t) => [
      uniqueIndex('Discount_code_key').on(t.code),
      index('Discount_automatic_active_idx').on(t.automatic, t.active),
      index('Discount_customerGroupId_idx').on(t.customerGroupId),
    ]
  );
  const PluginData = table(
    'PluginData',
    {
      id: k.id(),
      pluginId: k.text().notNull(),
      key: k.text().notNull(),
      value: k.text().notNull(),
      createdAt: createdAt(),
      updatedAt: updatedAt(),
    },
    (t) => [
      index('PluginData_pluginId_idx').on(t.pluginId),
      uniqueIndex('PluginData_pluginId_key_key').on(t.pluginId, t.key),
    ]
  );
  const Setting = table(
    'Setting',
    {
      id: k.id(),
      key: k.text().notNull(),
      value: k.text().notNull(),
      createdAt: createdAt(),
      updatedAt: updatedAt(),
    },
    (t) => [uniqueIndex('Setting_key_key').on(t.key)]
  );
  // One row per job of `app/core/scheduler/jobs.server.js`. The process that
  // moves `nextRunAt` forward runs the job.
  const JobSchedule = table(
    'JobSchedule',
    {
      id: k.id(),
      name: k.text().notNull(),
      nextRunAt: k.datetime().notNull(),
      createdAt: createdAt(),
      updatedAt: updatedAt(),
    },
    (t) => [uniqueIndex('JobSchedule_name_key').on(t.name)]
  );
  const Translation = table(
    'Translation',
    {
      id: k.id(),
      entityType: k.text().notNull(),
      entityId: k.text().notNull(),
      locale: k.text().notNull(),
      field: k.text().notNull(),
      value: k.text().notNull(),
      createdAt: createdAt(),
      updatedAt: updatedAt(),
    },
    (t) => [
      index('Translation_entityType_entityId_idx').on(t.entityType, t.entityId),
      uniqueIndex('Translation_entityType_entityId_locale_field_key').on(
        t.entityType,
        t.entityId,
        t.locale,
        t.field
      ),
    ]
  );
  const Slug = table(
    'Slug',
    {
      id: k.id(),
      entityType: k.text().notNull(),
      entityId: k.text().notNull(),
      locale: k.text().notNull(),
      slug: k.text().notNull(),
      canonical: flag(true),
      createdAt: createdAt(),
      updatedAt: updatedAt(),
    },
    (t) => [
      uniqueIndex('Slug_slug_key').on(t.slug),
      index('Slug_entityType_entityId_idx').on(t.entityType, t.entityId),
      uniqueIndex('Slug_entityType_entityId_locale_key').on(
        t.entityType,
        t.entityId,
        t.locale
      ),
    ]
  );

  // ─── W1: Search — Product attributes for faceted filtering ───
  const ProductAttribute = table(
    'ProductAttribute',
    {
      id: k.id(),
      productId: k.text().notNull(),
      name: k.text().notNull(),
      position: k.integer().notNull().default(0),
      createdAt: createdAt(),
      updatedAt: updatedAt(),
    },
    (t) => [
      index('ProductAttribute_productId_idx').on(t.productId),
      index('ProductAttribute_name_idx').on(t.name),
      foreignKey({
        name: 'ProductAttribute_productId_fkey',
        columns: [t.productId],
        foreignColumns: [Product.id],
      })
        .onDelete('cascade')
        .onUpdate('cascade'),
    ]
  );
  const ProductAttributeValue = table(
    'ProductAttributeValue',
    {
      id: k.id(),
      attributeId: k.text().notNull(),
      value: k.text().notNull(),
      position: k.integer().notNull().default(0),
      createdAt: createdAt(),
      updatedAt: updatedAt(),
    },
    (t) => [
      index('ProductAttributeValue_attributeId_idx').on(t.attributeId),
      foreignKey({
        name: 'ProductAttributeValue_attributeId_fkey',
        columns: [t.attributeId],
        foreignColumns: [ProductAttribute.id],
      })
        .onDelete('cascade')
        .onUpdate('cascade'),
    ]
  );
  const WebhookEvent = table(
    'WebhookEvent',
    {
      id: k.id(),
      provider: k.text().notNull(),
      eventId: k.text().notNull(),
      type: k.text().notNull(),
      payload: k.text().notNull(),
      processedAt: k.datetime(),
      createdAt: createdAt(),
      updatedAt: updatedAt(),
    },
    (t) => [
      index('WebhookEvent_provider_idx').on(t.provider),
      uniqueIndex('WebhookEvent_provider_eventId_key').on(
        t.provider,
        t.eventId
      ),
    ]
  );

  // ─── W2: Public API + outbound webhooks ───
  const ApiKey = table(
    'ApiKey',
    {
      id: k.id(),
      label: k.text().notNull(),
      keyHash: k.text().notNull(),
      scopes: k.text().notNull().default('[]'),
      lastUsedAt: k.datetime(),
      expiresAt: k.datetime(),
      createdAt: createdAt(),
      updatedAt: updatedAt(),
    },
    (t) => [
      uniqueIndex('ApiKey_keyHash_key').on(t.keyHash),
      index('ApiKey_keyHash_idx').on(t.keyHash),
    ]
  );
  const WebhookSubscription = table('WebhookSubscription', {
    id: k.id(),
    label: k.text(),
    url: k.text().notNull(),
    events: k.text().notNull(),
    secret: k.text().notNull(),
    active: flag(true),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  });
  const WebhookDelivery = table(
    'WebhookDelivery',
    {
      id: k.id(),
      subscriptionId: k.text().notNull(),
      event: k.text().notNull(),
      payload: k.text().notNull(),
      status: k.text().notNull().default('pending'),
      attempts: k.integer().notNull().default(0),
      lastAttemptAt: k.datetime(),
      // When a pending delivery is due for its next attempt.
      nextRetryAt: k.datetime(),
      responseStatus: k.integer(),
      responseBody: k.text(),
      error: k.text(),
      createdAt: createdAt(),
      updatedAt: updatedAt(),
    },
    (t) => [
      index('WebhookDelivery_subscriptionId_idx').on(t.subscriptionId),
      index('WebhookDelivery_status_idx').on(t.status),
      index('WebhookDelivery_event_idx').on(t.event),
      index('WebhookDelivery_nextRetryAt_idx').on(t.nextRetryAt),
      index('WebhookDelivery_createdAt_idx').on(t.createdAt),
      foreignKey({
        name: 'WebhookDelivery_subscriptionId_fkey',
        columns: [t.subscriptionId],
        foreignColumns: [WebhookSubscription.id],
      })
        .onDelete('cascade')
        .onUpdate('cascade'),
    ]
  );

  // ─── W3: Payments breadth + promotions engine + tax classes ───
  const TaxClass = table(
    'TaxClass',
    {
      id: k.id(),
      name: k.text().notNull(),
      code: k.text().notNull(),
      rate: k.float().notNull().default(0),
      createdAt: createdAt(),
      updatedAt: updatedAt(),
    },
    (t) => [uniqueIndex('TaxClass_code_key').on(t.code)]
  );
  const OrderDiscount = table(
    'OrderDiscount',
    {
      id: k.id(),
      orderId: k.text().notNull(),
      discountId: k.text().notNull(),
      code: k.text(),
      type: k.text().notNull(),
      value: k.integer().notNull(),
      discountCents: k.integer().notNull(),
      createdAt: createdAt(),
    },
    (t) => [
      index('OrderDiscount_orderId_idx').on(t.orderId),
      index('OrderDiscount_discountId_idx').on(t.discountId),
      foreignKey({
        name: 'OrderDiscount_orderId_fkey',
        columns: [t.orderId],
        foreignColumns: [Order.id],
      })
        .onDelete('cascade')
        .onUpdate('cascade'),
      foreignKey({
        name: 'OrderDiscount_discountId_fkey',
        columns: [t.discountId],
        foreignColumns: [Discount.id],
      })
        .onDelete('restrict')
        .onUpdate('cascade'),
    ]
  );

  // ─── W4: Returns/RMA, fulfillment depth, documents ───
  const Return = table(
    'Return',
    {
      id: k.id(),
      orderId: k.text().notNull(),
      customerId: k.text(),
      status: k.text().notNull().default('requested'),
      reason: k.text(),
      resolution: k.text(),
      storeCreditCents: k.integer(),
      exchangeOrderId: k.text(),
      createdAt: createdAt(),
      updatedAt: updatedAt(),
    },
    (t) => [
      index('Return_orderId_idx').on(t.orderId),
      index('Return_customerId_idx').on(t.customerId),
      index('Return_status_idx').on(t.status),
      foreignKey({
        name: 'Return_orderId_fkey',
        columns: [t.orderId],
        foreignColumns: [Order.id],
      })
        .onDelete('cascade')
        .onUpdate('cascade'),
      foreignKey({
        name: 'Return_customerId_fkey',
        columns: [t.customerId],
        foreignColumns: [Customer.id],
      })
        .onDelete('set null')
        .onUpdate('cascade'),
    ]
  );
  const ReturnLine = table(
    'ReturnLine',
    {
      id: k.id(),
      returnId: k.text().notNull(),
      orderLineId: k.text().notNull(),
      quantity: k.integer().notNull(),
      restocked: flag(false),
      createdAt: createdAt(),
    },
    (t) => [
      index('ReturnLine_returnId_idx').on(t.returnId),
      index('ReturnLine_orderLineId_idx').on(t.orderLineId),
      foreignKey({
        name: 'ReturnLine_returnId_fkey',
        columns: [t.returnId],
        foreignColumns: [Return.id],
      })
        .onDelete('cascade')
        .onUpdate('cascade'),
      foreignKey({
        name: 'ReturnLine_orderLineId_fkey',
        columns: [t.orderLineId],
        foreignColumns: [OrderLine.id],
      })
        .onDelete('restrict')
        .onUpdate('cascade'),
    ]
  );
  const StoreCreditLedger = table(
    'StoreCreditLedger',
    {
      id: k.id(),
      customerId: k.text().notNull(),
      amountCents: k.integer().notNull(),
      balanceAfterCents: k.integer().notNull(),
      reason: k.text(),
      referenceType: k.text(),
      referenceId: k.text(),
      createdAt: createdAt(),
    },
    (t) => [
      index('StoreCreditLedger_customerId_idx').on(t.customerId),
      index('StoreCreditLedger_referenceType_referenceId_idx').on(
        t.referenceType,
        t.referenceId
      ),
      foreignKey({
        name: 'StoreCreditLedger_customerId_fkey',
        columns: [t.customerId],
        foreignColumns: [Customer.id],
      })
        .onDelete('cascade')
        .onUpdate('cascade'),
    ]
  );

  // ─── W5: CMS, navigation, reviews ───
  const Page = table(
    'Page',
    {
      id: k.id(),
      type: k.text().notNull().default('page'),
      status: k.text().notNull().default('draft'),
      publishedAt: k.datetime(),
      position: k.integer().notNull().default(0),
      createdAt: createdAt(),
      updatedAt: updatedAt(),
    },
    (t) => [
      index('Page_status_idx').on(t.status),
      index('Page_publishedAt_idx').on(t.publishedAt),
    ]
  );
  const Menu = table(
    'Menu',
    {
      id: k.id(),
      handle: k.text().notNull(),
      title: k.text().notNull(),
      createdAt: createdAt(),
      updatedAt: updatedAt(),
    },
    (t) => [uniqueIndex('Menu_handle_key').on(t.handle)]
  );
  const MenuItem = table(
    'MenuItem',
    {
      id: k.id(),
      menuId: k.text().notNull(),
      parentId: k.text(),
      label: k.text().notNull(),
      url: k.text(),
      pageId: k.text(),
      categoryId: k.text(),
      position: k.integer().notNull().default(0),
      openInNew: flag(false),
      createdAt: createdAt(),
      updatedAt: updatedAt(),
    },
    (t) => [
      index('MenuItem_menuId_idx').on(t.menuId),
      index('MenuItem_parentId_idx').on(t.parentId),
      foreignKey({
        name: 'MenuItem_menuId_fkey',
        columns: [t.menuId],
        foreignColumns: [Menu.id],
      })
        .onDelete('cascade')
        .onUpdate('cascade'),
      foreignKey({
        name: 'MenuItem_parentId_fkey',
        columns: [t.parentId],
        foreignColumns: [t.id],
      })
        .onDelete('set null')
        .onUpdate('cascade'),
      foreignKey({
        name: 'MenuItem_pageId_fkey',
        columns: [t.pageId],
        foreignColumns: [Page.id],
      })
        .onDelete('set null')
        .onUpdate('cascade'),
      foreignKey({
        name: 'MenuItem_categoryId_fkey',
        columns: [t.categoryId],
        foreignColumns: [Category.id],
      })
        .onDelete('set null')
        .onUpdate('cascade'),
    ]
  );
  const Review = table(
    'Review',
    {
      id: k.id(),
      productId: k.text().notNull(),
      customerId: k.text().notNull(),
      rating: k.integer().notNull(),
      title: k.text(),
      body: k.text().notNull(),
      status: k.text().notNull().default('pending'),
      verifiedPurchase: flag(false),
      createdAt: createdAt(),
      updatedAt: updatedAt(),
    },
    (t) => [
      index('Review_productId_status_idx').on(t.productId, t.status),
      index('Review_status_idx').on(t.status),
      uniqueIndex('Review_productId_customerId_key').on(
        t.productId,
        t.customerId
      ),
      foreignKey({
        name: 'Review_productId_fkey',
        columns: [t.productId],
        foreignColumns: [Product.id],
      })
        .onDelete('cascade')
        .onUpdate('cascade'),
      foreignKey({
        name: 'Review_customerId_fkey',
        columns: [t.customerId],
        foreignColumns: [Customer.id],
      })
        .onDelete('cascade')
        .onUpdate('cascade'),
    ]
  );

  // ─── W6: Reporting, audit, compliance ───
  const AuditLog = table(
    'AuditLog',
    {
      id: k.id(),
      actorType: k.text().notNull(),
      actorId: k.text(),
      actorEmail: k.text(),
      action: k.text().notNull(),
      entityType: k.text(),
      entityId: k.text(),
      diffJson: k.text(),
      metadataJson: k.text(),
      createdAt: createdAt(),
    },
    (t) => [
      index('AuditLog_actorId_idx').on(t.actorId),
      index('AuditLog_entityType_entityId_idx').on(t.entityType, t.entityId),
      index('AuditLog_action_idx').on(t.action),
      index('AuditLog_createdAt_idx').on(t.createdAt),
    ]
  );
  const ScheduledExport = table('ScheduledExport', {
    id: k.id(),
    label: k.text().notNull(),
    exportType: k.text().notNull(),
    filtersJson: k.text(),
    schedule: k.text().notNull(),
    recipientEmail: k.text(),
    lastRunAt: k.datetime(),
    // When the scheduler runs it next; null (a row from before the scheduler)
    // counts as due.
    nextRunAt: k.datetime(),
    active: flag(true),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  });
  const ExportRun = table(
    'ExportRun',
    {
      id: k.id(),
      scheduledExportId: k.text(),
      exportType: k.text().notNull(),
      status: k.text().notNull().default('pending'),
      rowCount: k.integer().notNull().default(0),
      fileContent: k.text(),
      error: k.text(),
      createdAt: createdAt(),
      completedAt: k.datetime(),
    },
    (t) => [
      index('ExportRun_scheduledExportId_idx').on(t.scheduledExportId),
      index('ExportRun_status_idx').on(t.status),
      index('ExportRun_createdAt_idx').on(t.createdAt),
      foreignKey({
        name: 'ExportRun_scheduledExportId_fkey',
        columns: [t.scheduledExportId],
        foreignColumns: [ScheduledExport.id],
      })
        .onDelete('set null')
        .onUpdate('cascade'),
    ]
  );

  // ─── W7: Inventory depth, B2B, gift cards, wishlists ───
  const Location = table(
    'Location',
    {
      id: k.id(),
      name: k.text().notNull(),
      code: k.text().notNull(),
      isDefault: flag(false),
      addressJson: k.text(),
      allowsPickup: flag(false),
      active: flag(true),
      createdAt: createdAt(),
      updatedAt: updatedAt(),
    },
    (t) => [uniqueIndex('Location_code_key').on(t.code)]
  );
  const InventoryLevel = table(
    'InventoryLevel',
    {
      id: k.id(),
      variantId: k.text().notNull(),
      locationId: k.text().notNull(),
      quantity: k.integer().notNull().default(0),
      createdAt: createdAt(),
      updatedAt: updatedAt(),
    },
    (t) => [
      index('InventoryLevel_variantId_idx').on(t.variantId),
      index('InventoryLevel_locationId_idx').on(t.locationId),
      uniqueIndex('InventoryLevel_variantId_locationId_key').on(
        t.variantId,
        t.locationId
      ),
      foreignKey({
        name: 'InventoryLevel_variantId_fkey',
        columns: [t.variantId],
        foreignColumns: [ProductVariant.id],
      })
        .onDelete('cascade')
        .onUpdate('cascade'),
      foreignKey({
        name: 'InventoryLevel_locationId_fkey',
        columns: [t.locationId],
        foreignColumns: [Location.id],
      })
        .onDelete('cascade')
        .onUpdate('cascade'),
    ]
  );
  const CustomerGroup = table(
    'CustomerGroup',
    {
      id: k.id(),
      name: k.text().notNull(),
      handle: k.text().notNull(),
      createdAt: createdAt(),
      updatedAt: updatedAt(),
    },
    (t) => [uniqueIndex('CustomerGroup_handle_key').on(t.handle)]
  );
  const CustomerGroupMember = table(
    'CustomerGroupMember',
    {
      id: k.id(),
      customerGroupId: k.text().notNull(),
      customerId: k.text().notNull(),
      createdAt: createdAt(),
    },
    (t) => [
      index('CustomerGroupMember_customerId_idx').on(t.customerId),
      uniqueIndex('CustomerGroupMember_customerGroupId_customerId_key').on(
        t.customerGroupId,
        t.customerId
      ),
      foreignKey({
        name: 'CustomerGroupMember_customerGroupId_fkey',
        columns: [t.customerGroupId],
        foreignColumns: [CustomerGroup.id],
      })
        .onDelete('cascade')
        .onUpdate('cascade'),
      foreignKey({
        name: 'CustomerGroupMember_customerId_fkey',
        columns: [t.customerId],
        foreignColumns: [Customer.id],
      })
        .onDelete('cascade')
        .onUpdate('cascade'),
    ]
  );
  const PriceList = table(
    'PriceList',
    {
      id: k.id(),
      name: k.text().notNull(),
      customerGroupId: k.text(),
      currency: k.text().notNull(),
      priority: k.integer().notNull().default(0),
      active: flag(true),
      startsAt: k.datetime(),
      expiresAt: k.datetime(),
      createdAt: createdAt(),
      updatedAt: updatedAt(),
    },
    (t) => [
      index('PriceList_customerGroupId_idx').on(t.customerGroupId),
      index('PriceList_currency_active_idx').on(t.currency, t.active),
      foreignKey({
        name: 'PriceList_customerGroupId_fkey',
        columns: [t.customerGroupId],
        foreignColumns: [CustomerGroup.id],
      })
        .onDelete('set null')
        .onUpdate('cascade'),
    ]
  );
  const PriceListEntry = table(
    'PriceListEntry',
    {
      id: k.id(),
      priceListId: k.text().notNull(),
      variantId: k.text().notNull(),
      priceCents: k.integer().notNull(),
      minQuantity: k.integer().notNull().default(1),
      createdAt: createdAt(),
      updatedAt: updatedAt(),
    },
    (t) => [
      index('PriceListEntry_variantId_idx').on(t.variantId),
      uniqueIndex('PriceListEntry_priceListId_variantId_minQuantity_key').on(
        t.priceListId,
        t.variantId,
        t.minQuantity
      ),
      foreignKey({
        name: 'PriceListEntry_priceListId_fkey',
        columns: [t.priceListId],
        foreignColumns: [PriceList.id],
      })
        .onDelete('cascade')
        .onUpdate('cascade'),
      foreignKey({
        name: 'PriceListEntry_variantId_fkey',
        columns: [t.variantId],
        foreignColumns: [ProductVariant.id],
      })
        .onDelete('cascade')
        .onUpdate('cascade'),
    ]
  );
  const GiftCard = table(
    'GiftCard',
    {
      id: k.id(),
      code: k.text().notNull(),
      initialBalanceCents: k.integer().notNull(),
      balanceCents: k.integer().notNull(),
      currency: k.text().notNull().default('USD'),
      customerId: k.text(),
      status: k.text().notNull().default('active'),
      expiresAt: k.datetime(),
      createdAt: createdAt(),
      updatedAt: updatedAt(),
    },
    (t) => [
      uniqueIndex('GiftCard_code_key').on(t.code),
      index('GiftCard_customerId_idx').on(t.customerId),
      index('GiftCard_status_idx').on(t.status),
      foreignKey({
        name: 'GiftCard_customerId_fkey',
        columns: [t.customerId],
        foreignColumns: [Customer.id],
      })
        .onDelete('set null')
        .onUpdate('cascade'),
    ]
  );
  const GiftCardRedemption = table(
    'GiftCardRedemption',
    {
      id: k.id(),
      giftCardId: k.text().notNull(),
      orderId: k.text(),
      amountCents: k.integer().notNull(),
      createdAt: createdAt(),
    },
    (t) => [
      index('GiftCardRedemption_giftCardId_idx').on(t.giftCardId),
      index('GiftCardRedemption_orderId_idx').on(t.orderId),
      foreignKey({
        name: 'GiftCardRedemption_giftCardId_fkey',
        columns: [t.giftCardId],
        foreignColumns: [GiftCard.id],
      })
        .onDelete('cascade')
        .onUpdate('cascade'),
      foreignKey({
        name: 'GiftCardRedemption_orderId_fkey',
        columns: [t.orderId],
        foreignColumns: [Order.id],
      })
        .onDelete('set null')
        .onUpdate('cascade'),
    ]
  );
  const Wishlist = table(
    'Wishlist',
    {
      id: k.id(),
      customerId: k.text().notNull(),
      name: k.text().notNull().default('Default'),
      isDefault: flag(true),
      createdAt: createdAt(),
      updatedAt: updatedAt(),
    },
    (t) => [
      index('Wishlist_customerId_idx').on(t.customerId),
      foreignKey({
        name: 'Wishlist_customerId_fkey',
        columns: [t.customerId],
        foreignColumns: [Customer.id],
      })
        .onDelete('cascade')
        .onUpdate('cascade'),
    ]
  );
  const WishlistItem = table(
    'WishlistItem',
    {
      id: k.id(),
      wishlistId: k.text().notNull(),
      variantId: k.text().notNull(),
      createdAt: createdAt(),
    },
    (t) => [
      index('WishlistItem_wishlistId_idx').on(t.wishlistId),
      uniqueIndex('WishlistItem_wishlistId_variantId_key').on(
        t.wishlistId,
        t.variantId
      ),
      foreignKey({
        name: 'WishlistItem_wishlistId_fkey',
        columns: [t.wishlistId],
        foreignColumns: [Wishlist.id],
      })
        .onDelete('cascade')
        .onUpdate('cascade'),
      foreignKey({
        name: 'WishlistItem_variantId_fkey',
        columns: [t.variantId],
        foreignColumns: [ProductVariant.id],
      })
        .onDelete('cascade')
        .onUpdate('cascade'),
    ]
  );
  const BackInStockSubscription = table(
    'BackInStockSubscription',
    {
      id: k.id(),
      variantId: k.text().notNull(),
      customerId: k.text(),
      email: k.text().notNull(),
      notifiedAt: k.datetime(),
      createdAt: createdAt(),
    },
    (t) => [
      index('BackInStockSubscription_variantId_notifiedAt_idx').on(
        t.variantId,
        t.notifiedAt
      ),
      uniqueIndex('BackInStockSubscription_variantId_email_key').on(
        t.variantId,
        t.email
      ),
      foreignKey({
        name: 'BackInStockSubscription_variantId_fkey',
        columns: [t.variantId],
        foreignColumns: [ProductVariant.id],
      })
        .onDelete('cascade')
        .onUpdate('cascade'),
      foreignKey({
        name: 'BackInStockSubscription_customerId_fkey',
        columns: [t.customerId],
        foreignColumns: [Customer.id],
      })
        .onDelete('set null')
        .onUpdate('cascade'),
    ]
  );
  const DigitalAsset = table(
    'DigitalAsset',
    {
      id: k.id(),
      productId: k.text().notNull(),
      fileName: k.text().notNull(),
      filePath: k.text().notNull(),
      fileSize: k.integer(),
      mimeType: k.text(),
      createdAt: createdAt(),
      updatedAt: updatedAt(),
    },
    (t) => [
      index('DigitalAsset_productId_idx').on(t.productId),
      foreignKey({
        name: 'DigitalAsset_productId_fkey',
        columns: [t.productId],
        foreignColumns: [Product.id],
      })
        .onDelete('cascade')
        .onUpdate('cascade'),
    ]
  );
  const BundleItem = table(
    'BundleItem',
    {
      id: k.id(),
      bundleProductId: k.text().notNull(),
      componentVariantId: k.text().notNull(),
      quantity: k.integer().notNull().default(1),
      createdAt: createdAt(),
    },
    (t) => [
      index('BundleItem_bundleProductId_idx').on(t.bundleProductId),
      uniqueIndex('BundleItem_bundleProductId_componentVariantId_key').on(
        t.bundleProductId,
        t.componentVariantId
      ),
      foreignKey({
        name: 'BundleItem_bundleProductId_fkey',
        columns: [t.bundleProductId],
        foreignColumns: [Product.id],
      })
        .onDelete('cascade')
        .onUpdate('cascade'),
      foreignKey({
        name: 'BundleItem_componentVariantId_fkey',
        columns: [t.componentVariantId],
        foreignColumns: [ProductVariant.id],
      })
        .onDelete('cascade')
        .onUpdate('cascade'),
    ]
  );

  // ─── W8: Platform hardening ───
  const RolePermission = table(
    'RolePermission',
    {
      id: k.id(),
      role: k.role().notNull(),
      resource: k.text().notNull(),
      action: k.text().notNull(),
    },
    (t) => [
      index('RolePermission_role_idx').on(t.role),
      uniqueIndex('RolePermission_role_resource_action_key').on(
        t.role,
        t.resource,
        t.action
      ),
    ]
  );

  // ─── W9: Loyalty, referrals, marketing, multi-store ───
  const LoyaltyTransaction = table(
    'LoyaltyTransaction',
    {
      id: k.id(),
      customerId: k.text().notNull(),
      points: k.integer().notNull(),
      balanceAfter: k.integer().notNull(),
      reason: k.text(),
      referenceType: k.text(),
      referenceId: k.text(),
      createdAt: createdAt(),
    },
    (t) => [
      index('LoyaltyTransaction_customerId_idx').on(t.customerId),
      index('LoyaltyTransaction_referenceType_referenceId_idx').on(
        t.referenceType,
        t.referenceId
      ),
      foreignKey({
        name: 'LoyaltyTransaction_customerId_fkey',
        columns: [t.customerId],
        foreignColumns: [Customer.id],
      })
        .onDelete('cascade')
        .onUpdate('cascade'),
    ]
  );
  const ReferralCode = table(
    'ReferralCode',
    {
      id: k.id(),
      customerId: k.text().notNull(),
      code: k.text().notNull(),
      createdAt: createdAt(),
    },
    (t) => [
      uniqueIndex('ReferralCode_customerId_key').on(t.customerId),
      uniqueIndex('ReferralCode_code_key').on(t.code),
      foreignKey({
        name: 'ReferralCode_customerId_fkey',
        columns: [t.customerId],
        foreignColumns: [Customer.id],
      })
        .onDelete('cascade')
        .onUpdate('cascade'),
    ]
  );
  const Referral = table(
    'Referral',
    {
      id: k.id(),
      referralCodeId: k.text().notNull(),
      referredCustomerId: k.text().notNull(),
      firstOrderId: k.text(),
      rewardGrantedAt: k.datetime(),
      createdAt: createdAt(),
    },
    (t) => [
      uniqueIndex('Referral_referredCustomerId_key').on(t.referredCustomerId),
      index('Referral_referralCodeId_idx').on(t.referralCodeId),
      foreignKey({
        name: 'Referral_referralCodeId_fkey',
        columns: [t.referralCodeId],
        foreignColumns: [ReferralCode.id],
      })
        .onDelete('cascade')
        .onUpdate('cascade'),
      foreignKey({
        name: 'Referral_referredCustomerId_fkey',
        columns: [t.referredCustomerId],
        foreignColumns: [Customer.id],
      })
        .onDelete('cascade')
        .onUpdate('cascade'),
    ]
  );
  const MarketingSegment = table('MarketingSegment', {
    id: k.id(),
    name: k.text().notNull(),
    rulesJson: k.text().notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  });
  const MarketingCampaign = table(
    'MarketingCampaign',
    {
      id: k.id(),
      segmentId: k.text().notNull(),
      name: k.text().notNull(),
      subject: k.text().notNull(),
      bodyHtml: k.text().notNull(),
      status: k.text().notNull().default('draft'),
      scheduledAt: k.datetime(),
      sentAt: k.datetime(),
      createdAt: createdAt(),
      updatedAt: updatedAt(),
    },
    (t) => [
      index('MarketingCampaign_segmentId_idx').on(t.segmentId),
      index('MarketingCampaign_status_idx').on(t.status),
      foreignKey({
        name: 'MarketingCampaign_segmentId_fkey',
        columns: [t.segmentId],
        foreignColumns: [MarketingSegment.id],
      })
        .onDelete('cascade')
        .onUpdate('cascade'),
    ]
  );
  const CampaignDelivery = table(
    'CampaignDelivery',
    {
      id: k.id(),
      campaignId: k.text().notNull(),
      customerId: k.text().notNull(),
      email: k.text().notNull(),
      status: k.text().notNull().default('pending'),
      sentAt: k.datetime(),
      createdAt: createdAt(),
    },
    (t) => [
      index('CampaignDelivery_campaignId_status_idx').on(
        t.campaignId,
        t.status
      ),
      uniqueIndex('CampaignDelivery_campaignId_customerId_key').on(
        t.campaignId,
        t.customerId
      ),
      foreignKey({
        name: 'CampaignDelivery_campaignId_fkey',
        columns: [t.campaignId],
        foreignColumns: [MarketingCampaign.id],
      })
        .onDelete('cascade')
        .onUpdate('cascade'),
      foreignKey({
        name: 'CampaignDelivery_customerId_fkey',
        columns: [t.customerId],
        foreignColumns: [Customer.id],
      })
        .onDelete('cascade')
        .onUpdate('cascade'),
    ]
  );
  const AbandonedCartSequence = table(
    'AbandonedCartSequence',
    {
      id: k.id(),
      name: k.text().notNull(),
      stepNumber: k.integer().notNull(),
      delayMinutes: k.integer().notNull(),
      subject: k.text().notNull(),
      active: flag(true),
      createdAt: createdAt(),
      updatedAt: updatedAt(),
    },
    (t) => [
      uniqueIndex('AbandonedCartSequence_stepNumber_key').on(t.stepNumber),
    ]
  );
  const AbandonedCartSend = table(
    'AbandonedCartSend',
    {
      id: k.id(),
      cartId: k.text().notNull(),
      sequenceId: k.text().notNull(),
      email: k.text().notNull(),
      sentAt: createdAt(),
    },
    (t) => [
      index('AbandonedCartSend_cartId_idx').on(t.cartId),
      uniqueIndex('AbandonedCartSend_cartId_sequenceId_key').on(
        t.cartId,
        t.sequenceId
      ),
      foreignKey({
        name: 'AbandonedCartSend_sequenceId_fkey',
        columns: [t.sequenceId],
        foreignColumns: [AbandonedCartSequence.id],
      })
        .onDelete('cascade')
        .onUpdate('cascade'),
    ]
  );
  const SalesChannel = table(
    'SalesChannel',
    {
      id: k.id(),
      name: k.text().notNull(),
      handle: k.text().notNull(),
      domain: k.text(),
      isDefault: flag(false),
      currency: k.text().notNull().default('USD'),
      locale: k.text().notNull().default('en'),
      active: flag(true),
      createdAt: createdAt(),
      updatedAt: updatedAt(),
    },
    (t) => [
      uniqueIndex('SalesChannel_handle_key').on(t.handle),
      uniqueIndex('SalesChannel_domain_key').on(t.domain),
    ]
  );
  const ChannelProduct = table(
    'ChannelProduct',
    {
      id: k.id(),
      channelId: k.text().notNull(),
      productId: k.text().notNull(),
      published: flag(true),
      createdAt: createdAt(),
    },
    (t) => [
      index('ChannelProduct_channelId_published_idx').on(
        t.channelId,
        t.published
      ),
      uniqueIndex('ChannelProduct_channelId_productId_key').on(
        t.channelId,
        t.productId
      ),
      foreignKey({
        name: 'ChannelProduct_channelId_fkey',
        columns: [t.channelId],
        foreignColumns: [SalesChannel.id],
      })
        .onDelete('cascade')
        .onUpdate('cascade'),
      foreignKey({
        name: 'ChannelProduct_productId_fkey',
        columns: [t.productId],
        foreignColumns: [Product.id],
      })
        .onDelete('cascade')
        .onUpdate('cascade'),
    ]
  );
  const ChannelPriceOverride = table(
    'ChannelPriceOverride',
    {
      id: k.id(),
      channelId: k.text().notNull(),
      variantId: k.text().notNull(),
      currency: k.text().notNull(),
      priceCents: k.integer().notNull(),
      createdAt: createdAt(),
      updatedAt: updatedAt(),
    },
    (t) => [
      index('ChannelPriceOverride_variantId_idx').on(t.variantId),
      uniqueIndex('ChannelPriceOverride_channelId_variantId_currency_key').on(
        t.channelId,
        t.variantId,
        t.currency
      ),
      foreignKey({
        name: 'ChannelPriceOverride_channelId_fkey',
        columns: [t.channelId],
        foreignColumns: [SalesChannel.id],
      })
        .onDelete('cascade')
        .onUpdate('cascade'),
      foreignKey({
        name: 'ChannelPriceOverride_variantId_fkey',
        columns: [t.variantId],
        foreignColumns: [ProductVariant.id],
      })
        .onDelete('cascade')
        .onUpdate('cascade'),
    ]
  );

  // ─── Collections, tags, relations, variant options ───
  const Collection = table(
    'Collection',
    {
      id: k.id(),
      handle: k.text().notNull(),
      collectionType: k.text().notNull().default('manual'),
      rulesJson: k.text(),
      position: k.integer().notNull().default(0),
      publishedAt: k.datetime(),
      createdAt: createdAt(),
      updatedAt: updatedAt(),
    },
    (t) => [
      uniqueIndex('Collection_handle_key').on(t.handle),
      index('Collection_collectionType_idx').on(t.collectionType),
    ]
  );
  const CollectionProduct = table(
    'CollectionProduct',
    {
      id: k.id(),
      collectionId: k.text().notNull(),
      productId: k.text().notNull(),
      position: k.integer().notNull().default(0),
      createdAt: createdAt(),
    },
    (t) => [
      index('CollectionProduct_productId_idx').on(t.productId),
      uniqueIndex('CollectionProduct_collectionId_productId_key').on(
        t.collectionId,
        t.productId
      ),
      foreignKey({
        name: 'CollectionProduct_collectionId_fkey',
        columns: [t.collectionId],
        foreignColumns: [Collection.id],
      })
        .onDelete('cascade')
        .onUpdate('cascade'),
      foreignKey({
        name: 'CollectionProduct_productId_fkey',
        columns: [t.productId],
        foreignColumns: [Product.id],
      })
        .onDelete('cascade')
        .onUpdate('cascade'),
    ]
  );
  const ProductTag = table(
    'ProductTag',
    {
      id: k.id(),
      name: k.text().notNull(),
      createdAt: createdAt(),
    },
    (t) => [uniqueIndex('ProductTag_name_key').on(t.name)]
  );
  const ProductTagAssignment = table(
    'ProductTagAssignment',
    {
      id: k.id(),
      productId: k.text().notNull(),
      tagId: k.text().notNull(),
      createdAt: createdAt(),
    },
    (t) => [
      index('ProductTagAssignment_tagId_idx').on(t.tagId),
      uniqueIndex('ProductTagAssignment_productId_tagId_key').on(
        t.productId,
        t.tagId
      ),
      foreignKey({
        name: 'ProductTagAssignment_productId_fkey',
        columns: [t.productId],
        foreignColumns: [Product.id],
      })
        .onDelete('cascade')
        .onUpdate('cascade'),
      foreignKey({
        name: 'ProductTagAssignment_tagId_fkey',
        columns: [t.tagId],
        foreignColumns: [ProductTag.id],
      })
        .onDelete('cascade')
        .onUpdate('cascade'),
    ]
  );
  const ProductRelation = table(
    'ProductRelation',
    {
      id: k.id(),
      productId: k.text().notNull(),
      relatedId: k.text().notNull(),
      relationType: k.text().notNull(),
      position: k.integer().notNull().default(0),
      createdAt: createdAt(),
    },
    (t) => [
      index('ProductRelation_relatedId_idx').on(t.relatedId),
      uniqueIndex('ProductRelation_productId_relatedId_relationType_key').on(
        t.productId,
        t.relatedId,
        t.relationType
      ),
      foreignKey({
        name: 'ProductRelation_productId_fkey',
        columns: [t.productId],
        foreignColumns: [Product.id],
      })
        .onDelete('cascade')
        .onUpdate('cascade'),
      foreignKey({
        name: 'ProductRelation_relatedId_fkey',
        columns: [t.relatedId],
        foreignColumns: [Product.id],
      })
        .onDelete('cascade')
        .onUpdate('cascade'),
    ]
  );
  const VariantOptionValue = table(
    'VariantOptionValue',
    {
      id: k.id(),
      variantId: k.text().notNull(),
      optionValueId: k.text().notNull(),
      createdAt: createdAt(),
    },
    (t) => [
      index('VariantOptionValue_optionValueId_idx').on(t.optionValueId),
      uniqueIndex('VariantOptionValue_variantId_optionValueId_key').on(
        t.variantId,
        t.optionValueId
      ),
      foreignKey({
        name: 'VariantOptionValue_variantId_fkey',
        columns: [t.variantId],
        foreignColumns: [ProductVariant.id],
      })
        .onDelete('cascade')
        .onUpdate('cascade'),
      foreignKey({
        name: 'VariantOptionValue_optionValueId_fkey',
        columns: [t.optionValueId],
        foreignColumns: [ProductOptionValue.id],
      })
        .onDelete('cascade')
        .onUpdate('cascade'),
    ]
  );

  // ─── Subscriptions (recurring billing) ───
  const SubscriptionPlan = table(
    'SubscriptionPlan',
    {
      id: k.id(),
      name: k.text().notNull(),
      variantId: k.text(),
      interval: k.text().notNull(),
      intervalCount: k.integer().notNull().default(1),
      active: flag(true),
      createdAt: createdAt(),
      updatedAt: updatedAt(),
    },
    (t) => [
      index('SubscriptionPlan_variantId_idx').on(t.variantId),
      foreignKey({
        name: 'SubscriptionPlan_variantId_fkey',
        columns: [t.variantId],
        foreignColumns: [ProductVariant.id],
      })
        .onDelete('set null')
        .onUpdate('cascade'),
    ]
  );
  const Subscription = table(
    'Subscription',
    {
      id: k.id(),
      customerId: k.text().notNull(),
      planId: k.text().notNull(),
      status: k.text().notNull().default('active'),
      externalSubscriptionId: k.text(),
      currentPeriodEnd: k.datetime(),
      createdAt: createdAt(),
      updatedAt: updatedAt(),
    },
    (t) => [
      index('Subscription_customerId_idx').on(t.customerId),
      index('Subscription_planId_idx').on(t.planId),
      index('Subscription_status_idx').on(t.status),
      foreignKey({
        name: 'Subscription_customerId_fkey',
        columns: [t.customerId],
        foreignColumns: [Customer.id],
      })
        .onDelete('cascade')
        .onUpdate('cascade'),
      foreignKey({
        name: 'Subscription_planId_fkey',
        columns: [t.planId],
        foreignColumns: [SubscriptionPlan.id],
      })
        .onDelete('restrict')
        .onUpdate('cascade'),
    ]
  );

  // ─── POS (in-store orders) ───
  const PosSession = table(
    'PosSession',
    {
      id: k.id(),
      staffId: k.text().notNull(),
      locationId: k.text(),
      status: k.text().notNull().default('open'),
      openedAt: createdAt(),
      closedAt: k.datetime(),
      createdAt: createdAt(),
      updatedAt: updatedAt(),
    },
    (t) => [
      index('PosSession_staffId_idx').on(t.staffId),
      index('PosSession_locationId_idx').on(t.locationId),
      foreignKey({
        name: 'PosSession_staffId_fkey',
        columns: [t.staffId],
        foreignColumns: [User.id],
      })
        .onDelete('restrict')
        .onUpdate('cascade'),
      foreignKey({
        name: 'PosSession_locationId_fkey',
        columns: [t.locationId],
        foreignColumns: [Location.id],
      })
        .onDelete('set null')
        .onUpdate('cascade'),
    ]
  );
  const PosOrder = table(
    'PosOrder',
    {
      id: k.id(),
      posSessionId: k.text().notNull(),
      orderId: k.text(),
      status: k.text().notNull().default('draft'),
      totalCents: k.integer().notNull().default(0),
      currency: k.text().notNull().default('USD'),
      createdAt: createdAt(),
      updatedAt: updatedAt(),
    },
    (t) => [
      uniqueIndex('PosOrder_orderId_key').on(t.orderId),
      index('PosOrder_posSessionId_idx').on(t.posSessionId),
      foreignKey({
        name: 'PosOrder_posSessionId_fkey',
        columns: [t.posSessionId],
        foreignColumns: [PosSession.id],
      })
        .onDelete('cascade')
        .onUpdate('cascade'),
      foreignKey({
        name: 'PosOrder_orderId_fkey',
        columns: [t.orderId],
        foreignColumns: [Order.id],
      })
        .onDelete('set null')
        .onUpdate('cascade'),
    ]
  );

  // ─── B2B: company accounts and quotes ───
  const Company = table(
    'Company',
    {
      id: k.id(),
      name: k.text().notNull(),
      taxId: k.text(),
      netTermsDays: k.integer().notNull().default(30),
      active: flag(true),
      createdAt: createdAt(),
      updatedAt: updatedAt(),
    },
    (t) => [index('Company_name_idx').on(t.name)]
  );
  const CompanyMember = table(
    'CompanyMember',
    {
      id: k.id(),
      companyId: k.text().notNull(),
      customerId: k.text().notNull(),
      role: k.text().notNull().default('buyer'),
      createdAt: createdAt(),
    },
    (t) => [
      index('CompanyMember_customerId_idx').on(t.customerId),
      uniqueIndex('CompanyMember_companyId_customerId_key').on(
        t.companyId,
        t.customerId
      ),
      foreignKey({
        name: 'CompanyMember_companyId_fkey',
        columns: [t.companyId],
        foreignColumns: [Company.id],
      })
        .onDelete('cascade')
        .onUpdate('cascade'),
      foreignKey({
        name: 'CompanyMember_customerId_fkey',
        columns: [t.customerId],
        foreignColumns: [Customer.id],
      })
        .onDelete('cascade')
        .onUpdate('cascade'),
    ]
  );
  const Quote = table(
    'Quote',
    {
      id: k.id(),
      quoteNumber: k.text().notNull(),
      companyId: k.text().notNull(),
      customerId: k.text(),
      status: k.text().notNull().default('draft'),
      currency: k.text().notNull().default('USD'),
      subtotalCents: k.integer().notNull().default(0),
      totalCents: k.integer().notNull().default(0),
      expiresAt: k.datetime(),
      notes: k.text(),
      orderId: k.text(),
      createdAt: createdAt(),
      updatedAt: updatedAt(),
    },
    (t) => [
      uniqueIndex('Quote_quoteNumber_key').on(t.quoteNumber),
      uniqueIndex('Quote_orderId_key').on(t.orderId),
      index('Quote_companyId_idx').on(t.companyId),
      index('Quote_customerId_idx').on(t.customerId),
      index('Quote_status_idx').on(t.status),
      foreignKey({
        name: 'Quote_companyId_fkey',
        columns: [t.companyId],
        foreignColumns: [Company.id],
      })
        .onDelete('cascade')
        .onUpdate('cascade'),
      foreignKey({
        name: 'Quote_customerId_fkey',
        columns: [t.customerId],
        foreignColumns: [Customer.id],
      })
        .onDelete('set null')
        .onUpdate('cascade'),
      foreignKey({
        name: 'Quote_orderId_fkey',
        columns: [t.orderId],
        foreignColumns: [Order.id],
      })
        .onDelete('set null')
        .onUpdate('cascade'),
    ]
  );
  const QuoteLine = table(
    'QuoteLine',
    {
      id: k.id(),
      quoteId: k.text().notNull(),
      variantId: k.text().notNull(),
      quantity: k.integer().notNull(),
      priceCents: k.integer().notNull(),
      titleSnapshot: k.text(),
      createdAt: createdAt(),
    },
    (t) => [
      index('QuoteLine_quoteId_idx').on(t.quoteId),
      index('QuoteLine_variantId_idx').on(t.variantId),
      foreignKey({
        name: 'QuoteLine_quoteId_fkey',
        columns: [t.quoteId],
        foreignColumns: [Quote.id],
      })
        .onDelete('cascade')
        .onUpdate('cascade'),
      foreignKey({
        name: 'QuoteLine_variantId_fkey',
        columns: [t.variantId],
        foreignColumns: [ProductVariant.id],
      })
        .onDelete('cascade')
        .onUpdate('cascade'),
    ]
  );

  return {
    User,
    Session,
    Account,
    Verification,
    TwoFactor,
    Customer,
    CustomerSession,
    CustomerAccount,
    CustomerVerification,
    CustomerTwoFactor,
    Address,
    Product,
    ProductVariant,
    VariantPrice,
    ProductOption,
    ProductOptionValue,
    Category,
    ProductCategory,
    Media,
    ProductMedia,
    Cart,
    CartLine,
    CheckoutSession,
    Order,
    OrderLine,
    Shipment,
    ShipmentLine,
    Refund,
    Discount,
    PluginData,
    Setting,
    JobSchedule,
    Translation,
    Slug,
    ProductAttribute,
    ProductAttributeValue,
    WebhookEvent,
    ApiKey,
    WebhookSubscription,
    WebhookDelivery,
    TaxClass,
    OrderDiscount,
    Return,
    ReturnLine,
    StoreCreditLedger,
    Page,
    Menu,
    MenuItem,
    Review,
    AuditLog,
    ScheduledExport,
    ExportRun,
    Location,
    InventoryLevel,
    CustomerGroup,
    CustomerGroupMember,
    PriceList,
    PriceListEntry,
    GiftCard,
    GiftCardRedemption,
    Wishlist,
    WishlistItem,
    BackInStockSubscription,
    DigitalAsset,
    BundleItem,
    RolePermission,
    LoyaltyTransaction,
    ReferralCode,
    Referral,
    MarketingSegment,
    MarketingCampaign,
    CampaignDelivery,
    AbandonedCartSequence,
    AbandonedCartSend,
    SalesChannel,
    ChannelProduct,
    ChannelPriceOverride,
    Collection,
    CollectionProduct,
    ProductTag,
    ProductTagAssignment,
    ProductRelation,
    VariantOptionValue,
    SubscriptionPlan,
    Subscription,
    PosSession,
    PosOrder,
    Company,
    CompanyMember,
    Quote,
    QuoteLine,
  };
}
