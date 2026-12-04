// /api/admin/v1/* — the Admin REST API (admin-scoped API key required).
// `controllers` pairs each route map node with its handler module; app/router.js
// maps them behind `middleware`. The setup routes (/api/admin/v1/setup*) need
// no API key and are mapped on their own.

import { rateLimitMiddleware } from '#/libs/rate-limit.server';
import { adminApiAuditMiddleware } from '#/core/api-keys/audit-middleware.server';
import { adminApiKeyMiddleware } from '#/core/api-keys/middleware.server';

import { routes } from '#/routes';
import addressValidationProviders from '#/routes/api/admin/v1/address-validation/providers';
import addressValidationValidate from '#/routes/api/admin/v1/address-validation/validate';
import adminUsers from '#/routes/api/admin/v1/admin-users';
import adminUsersId from '#/routes/api/admin/v1/admin-users/$id';
import apiKeys from '#/routes/api/admin/v1/api-keys';
import apiKeysId from '#/routes/api/admin/v1/api-keys/$id';
import auditLogs from '#/routes/api/admin/v1/audit-logs';
import auditLogsId from '#/routes/api/admin/v1/audit-logs/$id';
import backInStockSubscriptions from '#/routes/api/admin/v1/back-in-stock-subscriptions';
import backInStockSubscriptionsId from '#/routes/api/admin/v1/back-in-stock-subscriptions/$id';
import categories from '#/routes/api/admin/v1/categories';
import categoriesId from '#/routes/api/admin/v1/categories/$id';
import channels from '#/routes/api/admin/v1/channels';
import channelsId from '#/routes/api/admin/v1/channels/$id';
import collections from '#/routes/api/admin/v1/collections';
import collectionsId from '#/routes/api/admin/v1/collections/$id';
import companies from '#/routes/api/admin/v1/companies';
import companiesId from '#/routes/api/admin/v1/companies/$id';
import customers from '#/routes/api/admin/v1/customers';
import customersId from '#/routes/api/admin/v1/customers/$id';
import customersIdConsent from '#/routes/api/admin/v1/customers/$id/consent';
import customersIdDataExport from '#/routes/api/admin/v1/customers/$id/data-export';
import customersIdErase from '#/routes/api/admin/v1/customers/$id/erase';
import customersIdStoreCredit from '#/routes/api/admin/v1/customers/$id/store-credit';
import discounts from '#/routes/api/admin/v1/discounts';
import discountsId from '#/routes/api/admin/v1/discounts/$id';
import exportRunsId from '#/routes/api/admin/v1/export-runs/$id';
import giftCards from '#/routes/api/admin/v1/gift-cards';
import imports from '#/routes/api/admin/v1/imports';
import inventoryLevels from '#/routes/api/admin/v1/inventory/levels';
import inventoryLocations from '#/routes/api/admin/v1/inventory/locations';
import loyalty from '#/routes/api/admin/v1/loyalty';
import marketingAbandonedCartSequences from '#/routes/api/admin/v1/marketing/abandoned-cart-sequences';
import marketingAbandonedCartSequencesId from '#/routes/api/admin/v1/marketing/abandoned-cart-sequences/$id';
import marketingAbandonedCartSequencesRun from '#/routes/api/admin/v1/marketing/abandoned-cart-sequences/run';
import marketingCampaigns from '#/routes/api/admin/v1/marketing/campaigns';
import marketingCampaignsId from '#/routes/api/admin/v1/marketing/campaigns/$id';
import marketingCampaignsIdSend from '#/routes/api/admin/v1/marketing/campaigns/$id/send';
import marketingSegments from '#/routes/api/admin/v1/marketing/segments';
import marketingSegmentsId from '#/routes/api/admin/v1/marketing/segments/$id';
import media from '#/routes/api/admin/v1/media';
import mediaId from '#/routes/api/admin/v1/media/$id';
import menus from '#/routes/api/admin/v1/menus';
import menusHandle from '#/routes/api/admin/v1/menus/$handle';
import orders from '#/routes/api/admin/v1/orders';
import ordersId from '#/routes/api/admin/v1/orders/$id';
import ordersIdDocumentsInvoice from '#/routes/api/admin/v1/orders/$id/documents/invoice';
import ordersIdRefunds from '#/routes/api/admin/v1/orders/$id/refunds';
import ordersIdReturns from '#/routes/api/admin/v1/orders/$id/returns';
import ordersIdShipments from '#/routes/api/admin/v1/orders/$id/shipments';
import pages from '#/routes/api/admin/v1/pages';
import pagesId from '#/routes/api/admin/v1/pages/$id';
import plugins from '#/routes/api/admin/v1/plugins';
import pos from '#/routes/api/admin/v1/pos';
import posSessionsId from '#/routes/api/admin/v1/pos/sessions/$id';
import products from '#/routes/api/admin/v1/products';
import productsId from '#/routes/api/admin/v1/products/$id';
import quotes from '#/routes/api/admin/v1/quotes';
import quotesId from '#/routes/api/admin/v1/quotes/$id';
import reportsCustomers from '#/routes/api/admin/v1/reports/customers';
import reportsDashboard from '#/routes/api/admin/v1/reports/dashboard';
import reportsExports from '#/routes/api/admin/v1/reports/exports';
import reportsInventory from '#/routes/api/admin/v1/reports/inventory';
import reportsOps from '#/routes/api/admin/v1/reports/ops';
import reportsOverview from '#/routes/api/admin/v1/reports/overview';
import reportsSalesByCategory from '#/routes/api/admin/v1/reports/sales-by-category';
import reportsSalesByProduct from '#/routes/api/admin/v1/reports/sales-by-product';
import reportsSalesOverTime from '#/routes/api/admin/v1/reports/sales-over-time';
import returns from '#/routes/api/admin/v1/returns';
import returnsId from '#/routes/api/admin/v1/returns/$id';
import returnsIdAction from '#/routes/api/admin/v1/returns/$id/$action';
import reviews from '#/routes/api/admin/v1/reviews';
import reviewsId from '#/routes/api/admin/v1/reviews/$id';
import scheduledExports from '#/routes/api/admin/v1/scheduled-exports';
import scheduledExportsId from '#/routes/api/admin/v1/scheduled-exports/$id';
import scheduledExportsIdRun from '#/routes/api/admin/v1/scheduled-exports/$id/run';
import settings from '#/routes/api/admin/v1/settings';
import shipmentsIdDocumentsPackingSlip from '#/routes/api/admin/v1/shipments/$id/documents/packing-slip';
import storage from '#/routes/api/admin/v1/storage';
import subscriptions from '#/routes/api/admin/v1/subscriptions';
import subscriptionsId from '#/routes/api/admin/v1/subscriptions/$id';
import subscriptionsPlans from '#/routes/api/admin/v1/subscriptions/plans';
import subscriptionsPlansId from '#/routes/api/admin/v1/subscriptions/plans/$id';
import themes from '#/routes/api/admin/v1/themes';
import webhookSubscriptions from '#/routes/api/admin/v1/webhook-subscriptions';
import webhookSubscriptionsId from '#/routes/api/admin/v1/webhook-subscriptions/$id';
import wishlistItemsId from '#/routes/api/admin/v1/wishlist-items/$id';
import wishlists from '#/routes/api/admin/v1/wishlists';

/** @type {import('remix/router').Middleware[]} */
export const middleware = [
  rateLimitMiddleware('api-admin'),
  adminApiKeyMiddleware,
  adminApiAuditMiddleware,
];

export const controllers = [
  [routes.api.admin.v1.products, products],
  [routes.api.admin.v1.products.$id, productsId],
  [routes.api.admin.v1.categories, categories],
  [routes.api.admin.v1.categories.$id, categoriesId],
  [routes.api.admin.v1.themes, themes],
  [routes.api.admin.v1.plugins, plugins],
  [routes.api.admin.v1.orders, orders],
  [routes.api.admin.v1.orders.$id, ordersId],
  [routes.api.admin.v1.orders.$id.refunds, ordersIdRefunds],
  [routes.api.admin.v1.orders.$id.returns, ordersIdReturns],
  [routes.api.admin.v1.orders.$id.shipments, ordersIdShipments],
  [routes.api.admin.v1.orders.$id.documents.invoice, ordersIdDocumentsInvoice],
  [
    routes.api.admin.v1.shipments.$id.documents.packingSlip,
    shipmentsIdDocumentsPackingSlip,
  ],
  [routes.api.admin.v1.returns.$id.$action, returnsIdAction],
  [routes.api.admin.v1.returns.$id, returnsId],
  [routes.api.admin.v1.returns, returns],
  [routes.api.admin.v1.reviews.$id, reviewsId],
  [routes.api.admin.v1.reviews, reviews],
  [routes.api.admin.v1.pages.$id, pagesId],
  [routes.api.admin.v1.pages, pages],
  [routes.api.admin.v1.menus.$handle, menusHandle],
  [routes.api.admin.v1.menus, menus],
  [routes.api.admin.v1.customers, customers],
  [routes.api.admin.v1.customers.$id, customersId],
  [routes.api.admin.v1.customers.$id.storeCredit, customersIdStoreCredit],
  [routes.api.admin.v1.customers.$id.consent, customersIdConsent],
  [routes.api.admin.v1.customers.$id.dataExport, customersIdDataExport],
  [routes.api.admin.v1.customers.$id.erase, customersIdErase],
  [routes.api.admin.v1.inventory.locations, inventoryLocations],
  [routes.api.admin.v1.inventory.levels, inventoryLevels],
  [routes.api.admin.v1.giftCards, giftCards],
  [routes.api.admin.v1.loyalty, loyalty],
  [routes.api.admin.v1.settings, settings],
  [routes.api.admin.v1.storage, storage],
  [routes.api.admin.v1.addressValidation.providers, addressValidationProviders],
  [routes.api.admin.v1.addressValidation.validate, addressValidationValidate],
  [routes.api.admin.v1.media, media],
  [routes.api.admin.v1.media.$id, mediaId],
  [routes.api.admin.v1.adminUsers, adminUsers],
  [routes.api.admin.v1.adminUsers.$id, adminUsersId],
  [routes.api.admin.v1.auditLogs, auditLogs],
  [routes.api.admin.v1.auditLogs.$id, auditLogsId],
  [routes.api.admin.v1.wishlists, wishlists],
  [routes.api.admin.v1.wishlistItems.$id, wishlistItemsId],
  [
    routes.api.admin.v1.backInStockSubscriptions.$id,
    backInStockSubscriptionsId,
  ],
  [routes.api.admin.v1.backInStockSubscriptions, backInStockSubscriptions],
  [routes.api.admin.v1.pos.sessions.$id, posSessionsId],
  [routes.api.admin.v1.pos, pos],
  [routes.api.admin.v1.subscriptions.plans.$id, subscriptionsPlansId],
  [routes.api.admin.v1.subscriptions.plans, subscriptionsPlans],
  [routes.api.admin.v1.subscriptions.$id, subscriptionsId],
  [routes.api.admin.v1.subscriptions, subscriptions],
  [routes.api.admin.v1.discounts, discounts],
  [routes.api.admin.v1.discounts.$id, discountsId],
  [routes.api.admin.v1.collections, collections],
  [routes.api.admin.v1.collections.$id, collectionsId],
  [routes.api.admin.v1.channels, channels],
  [routes.api.admin.v1.channels.$id, channelsId],
  [routes.api.admin.v1.companies.$id, companiesId],
  [routes.api.admin.v1.companies, companies],
  [routes.api.admin.v1.quotes.$id, quotesId],
  [routes.api.admin.v1.quotes, quotes],
  [routes.api.admin.v1.apiKeys, apiKeys],
  [routes.api.admin.v1.apiKeys.$id, apiKeysId],
  [routes.api.admin.v1.webhookSubscriptions, webhookSubscriptions],
  [routes.api.admin.v1.webhookSubscriptions.$id, webhookSubscriptionsId],
  [routes.api.admin.v1.marketing.segments, marketingSegments],
  [routes.api.admin.v1.marketing.segments.$id, marketingSegmentsId],
  [routes.api.admin.v1.marketing.campaigns, marketingCampaigns],
  [routes.api.admin.v1.marketing.campaigns.$id, marketingCampaignsId],
  [routes.api.admin.v1.marketing.campaigns.$id.send, marketingCampaignsIdSend],
  [
    routes.api.admin.v1.marketing.abandonedCartSequences,
    marketingAbandonedCartSequences,
  ],
  [
    routes.api.admin.v1.marketing.abandonedCartSequences.run,
    marketingAbandonedCartSequencesRun,
  ],
  [
    routes.api.admin.v1.marketing.abandonedCartSequences.$id,
    marketingAbandonedCartSequencesId,
  ],
  [routes.api.admin.v1.reports.overview, reportsOverview],
  [routes.api.admin.v1.reports.salesOverTime, reportsSalesOverTime],
  [routes.api.admin.v1.reports.salesByProduct, reportsSalesByProduct],
  [routes.api.admin.v1.reports.salesByCategory, reportsSalesByCategory],
  [routes.api.admin.v1.reports.ops, reportsOps],
  [routes.api.admin.v1.reports.customers, reportsCustomers],
  [routes.api.admin.v1.reports.inventory, reportsInventory],
  [routes.api.admin.v1.reports.exports, reportsExports],
  [routes.api.admin.v1.reports.dashboard, reportsDashboard],
  [routes.api.admin.v1.scheduledExports, scheduledExports],
  [routes.api.admin.v1.scheduledExports.$id, scheduledExportsId],
  [routes.api.admin.v1.scheduledExports.$id.run, scheduledExportsIdRun],
  [routes.api.admin.v1.exportRuns.$id, exportRunsId],
  [routes.api.admin.v1.imports, imports],
];
