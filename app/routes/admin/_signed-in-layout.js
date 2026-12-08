// The signed-in admin pages on Remix (the successor of the React
// `_layout.jsx` route): `middleware` requires an admin session and loads the
// admin locale and the shell data; `controllers` pairs each route map node
// with its handler module (app/router.js maps them). The React layout still
// wraps the admin pages that have not moved.

import { routes } from '#/routes';
import apiSettings from '#/routes/admin/api-settings/index';
import apiKeysNew from '#/routes/admin/api-settings/keys/new';
import apiWebhooksNew from '#/routes/admin/api-settings/webhooks/new';
import auditLog from '#/routes/admin/audit-log';
import backInStock from '#/routes/admin/back-in-stock/index';
import category from '#/routes/admin/categories/$id';
import categories from '#/routes/admin/categories/index';
import categoriesNew from '#/routes/admin/categories/new';
import channel from '#/routes/admin/channels/$id';
import channels from '#/routes/admin/channels/index';
import channelsNew from '#/routes/admin/channels/new';
import collection from '#/routes/admin/collections/$id';
import collections from '#/routes/admin/collections/index';
import collectionsNew from '#/routes/admin/collections/new';
import company from '#/routes/admin/companies/$id';
import companies from '#/routes/admin/companies/index';
import companiesNew from '#/routes/admin/companies/new';
import customerGroup from '#/routes/admin/customer-groups/$id';
import customerGroups from '#/routes/admin/customer-groups/index';
import customerGroupsNew from '#/routes/admin/customer-groups/new';
import customer from '#/routes/admin/customers/$id';
import customers from '#/routes/admin/customers/index';
import customersNew from '#/routes/admin/customers/new';
import customersSearch from '#/routes/admin/customers/search';
import dashboard from '#/routes/admin/dashboard';
import discount from '#/routes/admin/discounts/$id';
import discounts from '#/routes/admin/discounts/index';
import discountsNew from '#/routes/admin/discounts/new';
import giftCards from '#/routes/admin/gift-cards/index';
import giftCardsNew from '#/routes/admin/gift-cards/new';
import importPage from '#/routes/admin/import/index';
import inventory from '#/routes/admin/inventory/index';
import inventoryNew from '#/routes/admin/inventory/new';
import loyalty from '#/routes/admin/loyalty/index';
import marketingCampaignsNew from '#/routes/admin/marketing/campaigns/new';
import marketing from '#/routes/admin/marketing/index';
import marketingSegmentsNew from '#/routes/admin/marketing/segments/new';
import marketingSequencesNew from '#/routes/admin/marketing/sequences/new';
import menus from '#/routes/admin/menus/index';
import order from '#/routes/admin/orders/$id';
import orderDocuments from '#/routes/admin/orders/$id/documents';
import orders from '#/routes/admin/orders/index';
import page from '#/routes/admin/pages/$id';
import pages from '#/routes/admin/pages/index';
import pagesNew from '#/routes/admin/pages/new';
import plugin from '#/routes/admin/plugins/$pluginId';
import plugins from '#/routes/admin/plugins/index';
import pos from '#/routes/admin/pos/index';
import priceList from '#/routes/admin/price-lists/$id';
import priceLists from '#/routes/admin/price-lists/index';
import priceListsNew from '#/routes/admin/price-lists/new';
import product from '#/routes/admin/products/$id';
import productMerchandising from '#/routes/admin/products/$id/merchandising';
import products from '#/routes/admin/products/index';
import productsNew from '#/routes/admin/products/new';
import quote from '#/routes/admin/quotes/$id';
import quotes from '#/routes/admin/quotes/index';
import quotesNew from '#/routes/admin/quotes/new';
import reportsExport from '#/routes/admin/reports/export';
import reports from '#/routes/admin/reports/index';
import reportsSchedulesNew from '#/routes/admin/reports/schedules/new';
import returns from '#/routes/admin/returns/index';
import reviews from '#/routes/admin/reviews/index';
import security from '#/routes/admin/security';
import settings from '#/routes/admin/settings/index';
import settingsUsersNew from '#/routes/admin/settings/users/new';
import shipmentDocuments from '#/routes/admin/shipments/$id/documents';
import subscription from '#/routes/admin/subscriptions/$id';
import subscriptions from '#/routes/admin/subscriptions/index';
import subscriptionsNew from '#/routes/admin/subscriptions/new';
import themes from '#/routes/admin/themes/index';
import wishlists from '#/routes/admin/wishlists/index';
import { adminMiddleware } from '#/ui/admin/page.server';

/** @type {import('remix/router').Middleware[]} */
export const middleware = [adminMiddleware];

export const controllers = [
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
