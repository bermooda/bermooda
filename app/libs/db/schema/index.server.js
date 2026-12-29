// app/libs/db/schema/index.server.js
// The tables of the active database (`DATABASE_PROVIDER` / `DATABASE_URL`,
// `#/libs/db/provider/index.server.js`) and their relations. Import tables
// from here: `import { Product } from '#/libs/db/schema/index.server.js'`.
// drizzle-kit reads this module once per dialect (`drizzle.config.js`).
//
// To change the schema, edit `./tables.server.js` (and `./relations.server.js`
// for relations), export a new table below, then run
// `npm run db:generate -- --name <change>` for the migrations of both
// dialects.

import { isPostgres } from '#/libs/db/provider/index.server.js';
import { postgresKit, Role } from '#/libs/db/schema/postgres.server.js';
import { defineSchemaRelations } from '#/libs/db/schema/relations.server.js';
import { sqliteKit } from '#/libs/db/schema/sqlite.server.js';
import { defineTables } from '#/libs/db/schema/tables.server.js';

const postgres = isPostgres();

export const tables = defineTables(postgres ? postgresKit : sqliteKit);

export const relations = defineSchemaRelations(tables);

/** The `Role` enum type (Postgres only; SQLite stores text). */
export const RoleEnum = postgres ? Role : undefined;

export const {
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
} = tables;
