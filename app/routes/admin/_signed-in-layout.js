// The signed-in admin pages on Remix (the successor of the React
// `_layout.jsx` route): `middleware` requires an admin session and loads the
// admin locale and the shell data; `controllers` pairs each route map node
// with its handler module (app/router.js maps them), behind the permissions
// the page needs. List a new page in `ADMIN_ACCESS` (`#/ui/admin/access.js`)
// too, or nobody may open it.

import { routes } from '#/routes.js';
import apiSettings from '#/routes/admin/api-settings/index.js';
import apiKeysNew from '#/routes/admin/api-settings/keys/new.js';
import apiWebhooksNew from '#/routes/admin/api-settings/webhooks/new.js';
import auditLog from '#/routes/admin/audit-log.js';
import backInStock from '#/routes/admin/back-in-stock/index.js';
import category from '#/routes/admin/categories/$id.js';
import categories from '#/routes/admin/categories/index.js';
import categoriesNew from '#/routes/admin/categories/new.js';
import channel from '#/routes/admin/channels/$id.js';
import channels from '#/routes/admin/channels/index.js';
import channelsNew from '#/routes/admin/channels/new.js';
import collection from '#/routes/admin/collections/$id.js';
import collections from '#/routes/admin/collections/index.js';
import collectionsNew from '#/routes/admin/collections/new.js';
import company from '#/routes/admin/companies/$id.js';
import companies from '#/routes/admin/companies/index.js';
import companiesNew from '#/routes/admin/companies/new.js';
import customerGroup from '#/routes/admin/customer-groups/$id.js';
import customerGroups from '#/routes/admin/customer-groups/index.js';
import customerGroupsNew from '#/routes/admin/customer-groups/new.js';
import customer from '#/routes/admin/customers/$id.js';
import customers from '#/routes/admin/customers/index.js';
import customersNew from '#/routes/admin/customers/new.js';
import customersSearch from '#/routes/admin/customers/search.js';
import dashboard from '#/routes/admin/dashboard.js';
import discount from '#/routes/admin/discounts/$id.js';
import discounts from '#/routes/admin/discounts/index.js';
import discountsNew from '#/routes/admin/discounts/new.js';
import giftCards from '#/routes/admin/gift-cards/index.js';
import giftCardsNew from '#/routes/admin/gift-cards/new.js';
import importPage from '#/routes/admin/import/index.js';
import inventory from '#/routes/admin/inventory/index.js';
import inventoryNew from '#/routes/admin/inventory/new.js';
import loyalty from '#/routes/admin/loyalty/index.js';
import marketingCampaignsNew from '#/routes/admin/marketing/campaigns/new.js';
import marketing from '#/routes/admin/marketing/index.js';
import marketingSegmentsNew from '#/routes/admin/marketing/segments/new.js';
import marketingSequencesNew from '#/routes/admin/marketing/sequences/new.js';
import menus from '#/routes/admin/menus/index.js';
import order from '#/routes/admin/orders/$id.js';
import orderDocuments from '#/routes/admin/orders/$id/documents.js';
import orders from '#/routes/admin/orders/index.js';
import page from '#/routes/admin/pages/$id.js';
import pages from '#/routes/admin/pages/index.js';
import pagesNew from '#/routes/admin/pages/new.js';
import plugin from '#/routes/admin/plugins/$pluginId.js';
import plugins from '#/routes/admin/plugins/index.js';
import pos from '#/routes/admin/pos/index.js';
import priceList from '#/routes/admin/price-lists/$id.js';
import priceLists from '#/routes/admin/price-lists/index.js';
import priceListsNew from '#/routes/admin/price-lists/new.js';
import product from '#/routes/admin/products/$id.js';
import productMerchandising from '#/routes/admin/products/$id/merchandising.js';
import products from '#/routes/admin/products/index.js';
import productsNew from '#/routes/admin/products/new.js';
import quote from '#/routes/admin/quotes/$id.js';
import quotes from '#/routes/admin/quotes/index.js';
import quotesNew from '#/routes/admin/quotes/new.js';
import reportsExport from '#/routes/admin/reports/export.js';
import reports from '#/routes/admin/reports/index.js';
import reportsSchedulesNew from '#/routes/admin/reports/schedules/new.js';
import returns from '#/routes/admin/returns/index.js';
import reviews from '#/routes/admin/reviews/index.js';
import security from '#/routes/admin/security.js';
import settings from '#/routes/admin/settings/index.js';
import settingsUsersNew from '#/routes/admin/settings/users/new.js';
import shipmentDocuments from '#/routes/admin/shipments/$id/documents.js';
import subscription from '#/routes/admin/subscriptions/$id.js';
import subscriptions from '#/routes/admin/subscriptions/index.js';
import subscriptionsNew from '#/routes/admin/subscriptions/new.js';
import themes from '#/routes/admin/themes/index.js';
import wishlists from '#/routes/admin/wishlists/index.js';
import { adminMiddleware, requireAccess } from '#/ui/admin/page.server.jsx';

/** @type {import('remix/router').Middleware[]} */
export const middleware = [adminMiddleware];

const signedInPages = [
  [routes.admin.security, security],
  [routes.admin.dashboard, dashboard],
  [routes.admin.auditLog, auditLog],
  [routes.admin.reports, reports],
  [routes.admin.reports.export, reportsExport],
  [routes.admin.reports.schedules.new, reportsSchedulesNew],
  [routes.admin.reviews, reviews],
  [routes.admin.backInStock, backInStock],
  [routes.admin.wishlists, wishlists],
  [routes.admin.customers, customers],
  [routes.admin.customers.new, customersNew],
  [routes.admin.customers.search, customersSearch],
  [routes.admin.customers.$id, customer],
  [routes.admin.customerGroups, customerGroups],
  [routes.admin.customerGroups.new, customerGroupsNew],
  [routes.admin.customerGroups.$id, customerGroup],
  [routes.admin.companies, companies],
  [routes.admin.companies.new, companiesNew],
  [routes.admin.companies.$id, company],
  [routes.admin.priceLists, priceLists],
  [routes.admin.priceLists.new, priceListsNew],
  [routes.admin.priceLists.$id, priceList],
  [routes.admin.giftCards, giftCards],
  [routes.admin.giftCards.new, giftCardsNew],
  [routes.admin.discounts, discounts],
  [routes.admin.discounts.new, discountsNew],
  [routes.admin.discounts.$id, discount],
  [routes.admin.products, products],
  [routes.admin.products.new, productsNew],
  [routes.admin.products.$id, product],
  [routes.admin.products.$id.merchandising, productMerchandising],
  [routes.admin.categories, categories],
  [routes.admin.categories.new, categoriesNew],
  [routes.admin.categories.$id, category],
  [routes.admin.collections, collections],
  [routes.admin.collections.new, collectionsNew],
  [routes.admin.collections.$id, collection],
  [routes.admin.pages, pages],
  [routes.admin.pages.new, pagesNew],
  [routes.admin.pages.$id, page],
  [routes.admin.menus, menus],
  [routes.admin.channels, channels],
  [routes.admin.channels.new, channelsNew],
  [routes.admin.channels.$id, channel],
  [routes.admin.settings, settings],
  [routes.admin.settings.users.new, settingsUsersNew],
  [routes.admin.apiSettings, apiSettings],
  [routes.admin.apiSettings.keys.new, apiKeysNew],
  [routes.admin.apiSettings.webhooks.new, apiWebhooksNew],
  [routes.admin.loyalty, loyalty],
  [routes.admin.themes, themes],
  [routes.admin.plugins, plugins],
  [routes.admin.plugins.$pluginId, plugin],
  [routes.admin.orders, orders],
  [routes.admin.orders.$id, order],
  [routes.admin.orders.$id.documents, orderDocuments],
  [routes.admin.returns, returns],
  [routes.admin.shipments.$id.documents, shipmentDocuments],
  [routes.admin.quotes, quotes],
  [routes.admin.quotes.new, quotesNew],
  [routes.admin.quotes.$id, quote],
  [routes.admin.subscriptions, subscriptions],
  [routes.admin.subscriptions.new, subscriptionsNew],
  [routes.admin.subscriptions.$id, subscription],
  [routes.admin.inventory, inventory],
  [routes.admin.inventory.new, inventoryNew],
  [routes.admin.marketing, marketing],
  [routes.admin.marketing.segments.new, marketingSegmentsNew],
  [routes.admin.marketing.campaigns.new, marketingCampaignsNew],
  [routes.admin.marketing.sequences.new, marketingSequencesNew],
  [routes.admin.import, importPage],
  [routes.admin.pos, pos],
];

export const controllers = signedInPages.map(([node, controller]) => [
  node,
  {
    ...controller,
    middleware: [requireAccess(node), ...(controller.middleware ?? [])],
  },
]);
