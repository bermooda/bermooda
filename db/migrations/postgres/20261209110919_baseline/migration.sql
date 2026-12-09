CREATE TYPE "Role" AS ENUM('admin', 'staff');--> statement-breakpoint
CREATE TABLE "AbandonedCartSend" (
	"id" text PRIMARY KEY,
	"cartId" text NOT NULL,
	"sequenceId" text NOT NULL,
	"email" text NOT NULL,
	"sentAt" timestamp(3) DEFAULT CURRENT_TIMESTAMP NOT NULL
);
--> statement-breakpoint
CREATE TABLE "AbandonedCartSequence" (
	"id" text PRIMARY KEY,
	"name" text NOT NULL,
	"stepNumber" integer NOT NULL,
	"delayMinutes" integer NOT NULL,
	"subject" text NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"createdAt" timestamp(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"updatedAt" timestamp(3) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "Account" (
	"id" text PRIMARY KEY,
	"accountId" text NOT NULL,
	"providerId" text NOT NULL,
	"userId" text NOT NULL,
	"accessToken" text,
	"refreshToken" text,
	"accessTokenExpiresAt" timestamp(3),
	"refreshTokenExpiresAt" timestamp(3),
	"scope" text,
	"idToken" text,
	"password" text,
	"createdAt" timestamp(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"updatedAt" timestamp(3) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "Address" (
	"id" text PRIMARY KEY,
	"customerId" text NOT NULL,
	"firstName" text NOT NULL,
	"lastName" text NOT NULL,
	"company" text,
	"line1" text NOT NULL,
	"line2" text,
	"city" text NOT NULL,
	"state" text,
	"postalCode" text,
	"country" text NOT NULL,
	"phone" text,
	"isDefault" boolean DEFAULT false NOT NULL,
	"createdAt" timestamp(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"updatedAt" timestamp(3) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ApiKey" (
	"id" text PRIMARY KEY,
	"label" text NOT NULL,
	"keyHash" text NOT NULL,
	"scopes" text DEFAULT '[]' NOT NULL,
	"lastUsedAt" timestamp(3),
	"expiresAt" timestamp(3),
	"createdAt" timestamp(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"updatedAt" timestamp(3) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "AuditLog" (
	"id" text PRIMARY KEY,
	"actorType" text NOT NULL,
	"actorId" text,
	"actorEmail" text,
	"action" text NOT NULL,
	"entityType" text,
	"entityId" text,
	"diffJson" text,
	"metadataJson" text,
	"createdAt" timestamp(3) DEFAULT CURRENT_TIMESTAMP NOT NULL
);
--> statement-breakpoint
CREATE TABLE "BackInStockSubscription" (
	"id" text PRIMARY KEY,
	"variantId" text NOT NULL,
	"customerId" text,
	"email" text NOT NULL,
	"notifiedAt" timestamp(3),
	"createdAt" timestamp(3) DEFAULT CURRENT_TIMESTAMP NOT NULL
);
--> statement-breakpoint
CREATE TABLE "BundleItem" (
	"id" text PRIMARY KEY,
	"bundleProductId" text NOT NULL,
	"componentVariantId" text NOT NULL,
	"quantity" integer DEFAULT 1 NOT NULL,
	"createdAt" timestamp(3) DEFAULT CURRENT_TIMESTAMP NOT NULL
);
--> statement-breakpoint
CREATE TABLE "CampaignDelivery" (
	"id" text PRIMARY KEY,
	"campaignId" text NOT NULL,
	"customerId" text NOT NULL,
	"email" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"sentAt" timestamp(3),
	"createdAt" timestamp(3) DEFAULT CURRENT_TIMESTAMP NOT NULL
);
--> statement-breakpoint
CREATE TABLE "Cart" (
	"id" text PRIMARY KEY,
	"customerId" text,
	"salesChannelId" text,
	"token" text NOT NULL,
	"currency" text DEFAULT 'USD' NOT NULL,
	"lockedAt" timestamp(3),
	"expiresAt" timestamp(3),
	"createdAt" timestamp(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"updatedAt" timestamp(3) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "CartLine" (
	"id" text PRIMARY KEY,
	"cartId" text NOT NULL,
	"variantId" text,
	"quantity" integer NOT NULL,
	"priceCentsSnapshot" integer NOT NULL,
	"titleSnapshot" text NOT NULL,
	"createdAt" timestamp(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"updatedAt" timestamp(3) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "Category" (
	"id" text PRIMARY KEY,
	"parentId" text,
	"position" integer DEFAULT 0 NOT NULL,
	"createdAt" timestamp(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"updatedAt" timestamp(3) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ChannelPriceOverride" (
	"id" text PRIMARY KEY,
	"channelId" text NOT NULL,
	"variantId" text NOT NULL,
	"currency" text NOT NULL,
	"priceCents" integer NOT NULL,
	"createdAt" timestamp(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"updatedAt" timestamp(3) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ChannelProduct" (
	"id" text PRIMARY KEY,
	"channelId" text NOT NULL,
	"productId" text NOT NULL,
	"published" boolean DEFAULT true NOT NULL,
	"createdAt" timestamp(3) DEFAULT CURRENT_TIMESTAMP NOT NULL
);
--> statement-breakpoint
CREATE TABLE "CheckoutSession" (
	"id" text PRIMARY KEY,
	"cartId" text NOT NULL,
	"customerId" text,
	"salesChannelId" text,
	"email" text,
	"step" text DEFAULT 'address' NOT NULL,
	"shippingAddressJson" text,
	"billingAddressJson" text,
	"shippingOptionJson" text,
	"paymentIntentId" text,
	"paymentProvider" text,
	"couponCode" text,
	"giftCardCode" text,
	"storeCreditCents" integer DEFAULT 0 NOT NULL,
	"loyaltyPointsCents" integer DEFAULT 0 NOT NULL,
	"vatId" text,
	"taxExempt" boolean DEFAULT false NOT NULL,
	"expiresAt" timestamp(3),
	"createdAt" timestamp(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"updatedAt" timestamp(3) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "Collection" (
	"id" text PRIMARY KEY,
	"handle" text NOT NULL,
	"collectionType" text DEFAULT 'manual' NOT NULL,
	"rulesJson" text,
	"position" integer DEFAULT 0 NOT NULL,
	"publishedAt" timestamp(3),
	"createdAt" timestamp(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"updatedAt" timestamp(3) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "CollectionProduct" (
	"id" text PRIMARY KEY,
	"collectionId" text NOT NULL,
	"productId" text NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"createdAt" timestamp(3) DEFAULT CURRENT_TIMESTAMP NOT NULL
);
--> statement-breakpoint
CREATE TABLE "Company" (
	"id" text PRIMARY KEY,
	"name" text NOT NULL,
	"taxId" text,
	"netTermsDays" integer DEFAULT 30 NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"createdAt" timestamp(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"updatedAt" timestamp(3) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "CompanyMember" (
	"id" text PRIMARY KEY,
	"companyId" text NOT NULL,
	"customerId" text NOT NULL,
	"role" text DEFAULT 'buyer' NOT NULL,
	"createdAt" timestamp(3) DEFAULT CURRENT_TIMESTAMP NOT NULL
);
--> statement-breakpoint
CREATE TABLE "Customer" (
	"id" text PRIMARY KEY,
	"email" text NOT NULL,
	"emailVerified" boolean DEFAULT false NOT NULL,
	"name" text,
	"image" text,
	"phone" text,
	"preferredLocale" text,
	"consentJson" text,
	"erasedAt" timestamp(3),
	"twoFactorEnabled" boolean DEFAULT false NOT NULL,
	"createdAt" timestamp(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"updatedAt" timestamp(3) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "CustomerAccount" (
	"id" text PRIMARY KEY,
	"accountId" text NOT NULL,
	"providerId" text NOT NULL,
	"customerId" text NOT NULL,
	"accessToken" text,
	"refreshToken" text,
	"accessTokenExpiresAt" timestamp(3),
	"refreshTokenExpiresAt" timestamp(3),
	"scope" text,
	"idToken" text,
	"password" text,
	"createdAt" timestamp(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"updatedAt" timestamp(3) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "CustomerGroup" (
	"id" text PRIMARY KEY,
	"name" text NOT NULL,
	"handle" text NOT NULL,
	"createdAt" timestamp(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"updatedAt" timestamp(3) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "CustomerGroupMember" (
	"id" text PRIMARY KEY,
	"customerGroupId" text NOT NULL,
	"customerId" text NOT NULL,
	"createdAt" timestamp(3) DEFAULT CURRENT_TIMESTAMP NOT NULL
);
--> statement-breakpoint
CREATE TABLE "CustomerSession" (
	"id" text PRIMARY KEY,
	"token" text NOT NULL,
	"customerId" text NOT NULL,
	"expiresAt" timestamp(3) NOT NULL,
	"ipAddress" text,
	"userAgent" text,
	"createdAt" timestamp(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"updatedAt" timestamp(3) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "CustomerTwoFactor" (
	"id" text PRIMARY KEY,
	"customerId" text NOT NULL,
	"secret" text NOT NULL,
	"backupCodes" text NOT NULL,
	"createdAt" timestamp(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"updatedAt" timestamp(3) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "CustomerVerification" (
	"id" text PRIMARY KEY,
	"identifier" text NOT NULL,
	"value" text NOT NULL,
	"expiresAt" timestamp(3) NOT NULL,
	"createdAt" timestamp(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"updatedAt" timestamp(3) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "DigitalAsset" (
	"id" text PRIMARY KEY,
	"productId" text NOT NULL,
	"fileName" text NOT NULL,
	"filePath" text NOT NULL,
	"fileSize" integer,
	"mimeType" text,
	"createdAt" timestamp(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"updatedAt" timestamp(3) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "Discount" (
	"id" text PRIMARY KEY,
	"code" text NOT NULL,
	"title" text,
	"type" text NOT NULL,
	"value" integer NOT NULL,
	"appliesTo" text DEFAULT 'order' NOT NULL,
	"minSubtotalCents" integer,
	"minQuantity" integer,
	"maxUsesCount" integer,
	"usedCount" integer DEFAULT 0 NOT NULL,
	"currency" text,
	"startsAt" timestamp(3),
	"expiresAt" timestamp(3),
	"automatic" boolean DEFAULT false NOT NULL,
	"stackable" boolean DEFAULT false NOT NULL,
	"priority" integer DEFAULT 0 NOT NULL,
	"customerGroupId" text,
	"rulesJson" text,
	"active" boolean DEFAULT true NOT NULL,
	"createdAt" timestamp(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"updatedAt" timestamp(3) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ExportRun" (
	"id" text PRIMARY KEY,
	"scheduledExportId" text,
	"exportType" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"rowCount" integer DEFAULT 0 NOT NULL,
	"fileContent" text,
	"error" text,
	"createdAt" timestamp(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"completedAt" timestamp(3)
);
--> statement-breakpoint
CREATE TABLE "GiftCard" (
	"id" text PRIMARY KEY,
	"code" text NOT NULL,
	"initialBalanceCents" integer NOT NULL,
	"balanceCents" integer NOT NULL,
	"currency" text DEFAULT 'USD' NOT NULL,
	"customerId" text,
	"status" text DEFAULT 'active' NOT NULL,
	"expiresAt" timestamp(3),
	"createdAt" timestamp(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"updatedAt" timestamp(3) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "GiftCardRedemption" (
	"id" text PRIMARY KEY,
	"giftCardId" text NOT NULL,
	"orderId" text,
	"amountCents" integer NOT NULL,
	"createdAt" timestamp(3) DEFAULT CURRENT_TIMESTAMP NOT NULL
);
--> statement-breakpoint
CREATE TABLE "InventoryLevel" (
	"id" text PRIMARY KEY,
	"variantId" text NOT NULL,
	"locationId" text NOT NULL,
	"quantity" integer DEFAULT 0 NOT NULL,
	"createdAt" timestamp(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"updatedAt" timestamp(3) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "Location" (
	"id" text PRIMARY KEY,
	"name" text NOT NULL,
	"code" text NOT NULL,
	"isDefault" boolean DEFAULT false NOT NULL,
	"addressJson" text,
	"allowsPickup" boolean DEFAULT false NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"createdAt" timestamp(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"updatedAt" timestamp(3) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "LoyaltyTransaction" (
	"id" text PRIMARY KEY,
	"customerId" text NOT NULL,
	"points" integer NOT NULL,
	"balanceAfter" integer NOT NULL,
	"reason" text,
	"referenceType" text,
	"referenceId" text,
	"createdAt" timestamp(3) DEFAULT CURRENT_TIMESTAMP NOT NULL
);
--> statement-breakpoint
CREATE TABLE "MarketingCampaign" (
	"id" text PRIMARY KEY,
	"segmentId" text NOT NULL,
	"name" text NOT NULL,
	"subject" text NOT NULL,
	"bodyHtml" text NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"scheduledAt" timestamp(3),
	"sentAt" timestamp(3),
	"createdAt" timestamp(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"updatedAt" timestamp(3) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "MarketingSegment" (
	"id" text PRIMARY KEY,
	"name" text NOT NULL,
	"rulesJson" text NOT NULL,
	"createdAt" timestamp(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"updatedAt" timestamp(3) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "Media" (
	"id" text PRIMARY KEY,
	"storageKey" text NOT NULL,
	"url" text NOT NULL,
	"mimeType" text NOT NULL,
	"width" integer,
	"height" integer,
	"variantsJson" text,
	"altText" text,
	"createdAt" timestamp(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"updatedAt" timestamp(3) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "Menu" (
	"id" text PRIMARY KEY,
	"handle" text NOT NULL,
	"title" text NOT NULL,
	"createdAt" timestamp(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"updatedAt" timestamp(3) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "MenuItem" (
	"id" text PRIMARY KEY,
	"menuId" text NOT NULL,
	"parentId" text,
	"label" text NOT NULL,
	"url" text,
	"pageId" text,
	"categoryId" text,
	"position" integer DEFAULT 0 NOT NULL,
	"openInNew" boolean DEFAULT false NOT NULL,
	"createdAt" timestamp(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"updatedAt" timestamp(3) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "Order" (
	"id" text PRIMARY KEY,
	"orderNumber" text NOT NULL,
	"customerId" text,
	"salesChannelId" text,
	"email" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"currency" text NOT NULL,
	"subtotalCents" integer NOT NULL,
	"shippingCents" integer DEFAULT 0 NOT NULL,
	"taxCents" integer DEFAULT 0 NOT NULL,
	"discountCents" integer DEFAULT 0 NOT NULL,
	"storeCreditCents" integer DEFAULT 0 NOT NULL,
	"giftCardCents" integer DEFAULT 0 NOT NULL,
	"loyaltyPointsCents" integer DEFAULT 0 NOT NULL,
	"totalCents" integer NOT NULL,
	"shippingAddressJson" text NOT NULL,
	"billingAddressJson" text,
	"paymentProvider" text,
	"paymentIntentId" text,
	"couponCode" text,
	"vatId" text,
	"taxExempt" boolean DEFAULT false NOT NULL,
	"notes" text,
	"createdAt" timestamp(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"updatedAt" timestamp(3) NOT NULL,
	"pickupLocationId" text
);
--> statement-breakpoint
CREATE TABLE "OrderDiscount" (
	"id" text PRIMARY KEY,
	"orderId" text NOT NULL,
	"discountId" text NOT NULL,
	"code" text,
	"type" text NOT NULL,
	"value" integer NOT NULL,
	"discountCents" integer NOT NULL,
	"createdAt" timestamp(3) DEFAULT CURRENT_TIMESTAMP NOT NULL
);
--> statement-breakpoint
CREATE TABLE "OrderLine" (
	"id" text PRIMARY KEY,
	"orderId" text NOT NULL,
	"variantId" text,
	"title" text NOT NULL,
	"sku" text,
	"quantity" integer NOT NULL,
	"fulfilledQuantity" integer DEFAULT 0 NOT NULL,
	"returnedQuantity" integer DEFAULT 0 NOT NULL,
	"priceCents" integer NOT NULL,
	"totalCents" integer NOT NULL,
	"createdAt" timestamp(3) DEFAULT CURRENT_TIMESTAMP NOT NULL
);
--> statement-breakpoint
CREATE TABLE "Page" (
	"id" text PRIMARY KEY,
	"type" text DEFAULT 'page' NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"publishedAt" timestamp(3),
	"position" integer DEFAULT 0 NOT NULL,
	"createdAt" timestamp(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"updatedAt" timestamp(3) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "PluginData" (
	"id" text PRIMARY KEY,
	"pluginId" text NOT NULL,
	"key" text NOT NULL,
	"value" text NOT NULL,
	"createdAt" timestamp(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"updatedAt" timestamp(3) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "PosOrder" (
	"id" text PRIMARY KEY,
	"posSessionId" text NOT NULL,
	"orderId" text,
	"status" text DEFAULT 'draft' NOT NULL,
	"totalCents" integer DEFAULT 0 NOT NULL,
	"currency" text DEFAULT 'USD' NOT NULL,
	"createdAt" timestamp(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"updatedAt" timestamp(3) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "PosSession" (
	"id" text PRIMARY KEY,
	"staffId" text NOT NULL,
	"locationId" text,
	"status" text DEFAULT 'open' NOT NULL,
	"openedAt" timestamp(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"closedAt" timestamp(3),
	"createdAt" timestamp(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"updatedAt" timestamp(3) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "PriceList" (
	"id" text PRIMARY KEY,
	"name" text NOT NULL,
	"customerGroupId" text,
	"currency" text NOT NULL,
	"priority" integer DEFAULT 0 NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"startsAt" timestamp(3),
	"expiresAt" timestamp(3),
	"createdAt" timestamp(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"updatedAt" timestamp(3) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "PriceListEntry" (
	"id" text PRIMARY KEY,
	"priceListId" text NOT NULL,
	"variantId" text NOT NULL,
	"priceCents" integer NOT NULL,
	"minQuantity" integer DEFAULT 1 NOT NULL,
	"createdAt" timestamp(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"updatedAt" timestamp(3) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "Product" (
	"id" text PRIMARY KEY,
	"productType" text DEFAULT 'physical' NOT NULL,
	"publishedAt" timestamp(3),
	"position" integer DEFAULT 0 NOT NULL,
	"createdAt" timestamp(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"updatedAt" timestamp(3) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ProductAttribute" (
	"id" text PRIMARY KEY,
	"productId" text NOT NULL,
	"name" text NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"createdAt" timestamp(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"updatedAt" timestamp(3) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ProductAttributeValue" (
	"id" text PRIMARY KEY,
	"attributeId" text NOT NULL,
	"value" text NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"createdAt" timestamp(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"updatedAt" timestamp(3) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ProductCategory" (
	"id" text PRIMARY KEY,
	"productId" text NOT NULL,
	"categoryId" text NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"createdAt" timestamp(3) DEFAULT CURRENT_TIMESTAMP NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ProductMedia" (
	"id" text PRIMARY KEY,
	"productId" text NOT NULL,
	"mediaId" text NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"createdAt" timestamp(3) DEFAULT CURRENT_TIMESTAMP NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ProductOption" (
	"id" text PRIMARY KEY,
	"productId" text NOT NULL,
	"name" text NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"createdAt" timestamp(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"updatedAt" timestamp(3) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ProductOptionValue" (
	"id" text PRIMARY KEY,
	"optionId" text NOT NULL,
	"value" text NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"createdAt" timestamp(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"updatedAt" timestamp(3) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ProductRelation" (
	"id" text PRIMARY KEY,
	"productId" text NOT NULL,
	"relatedId" text NOT NULL,
	"relationType" text NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"createdAt" timestamp(3) DEFAULT CURRENT_TIMESTAMP NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ProductTag" (
	"id" text PRIMARY KEY,
	"name" text NOT NULL,
	"createdAt" timestamp(3) DEFAULT CURRENT_TIMESTAMP NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ProductTagAssignment" (
	"id" text PRIMARY KEY,
	"productId" text NOT NULL,
	"tagId" text NOT NULL,
	"createdAt" timestamp(3) DEFAULT CURRENT_TIMESTAMP NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ProductVariant" (
	"id" text PRIMARY KEY,
	"productId" text NOT NULL,
	"sku" text,
	"inventoryCount" integer DEFAULT 0 NOT NULL,
	"inventoryTracked" boolean DEFAULT true NOT NULL,
	"taxClassId" text,
	"position" integer DEFAULT 0 NOT NULL,
	"createdAt" timestamp(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"updatedAt" timestamp(3) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "Quote" (
	"id" text PRIMARY KEY,
	"quoteNumber" text NOT NULL,
	"companyId" text NOT NULL,
	"customerId" text,
	"status" text DEFAULT 'draft' NOT NULL,
	"currency" text DEFAULT 'USD' NOT NULL,
	"subtotalCents" integer DEFAULT 0 NOT NULL,
	"totalCents" integer DEFAULT 0 NOT NULL,
	"expiresAt" timestamp(3),
	"notes" text,
	"orderId" text,
	"createdAt" timestamp(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"updatedAt" timestamp(3) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "QuoteLine" (
	"id" text PRIMARY KEY,
	"quoteId" text NOT NULL,
	"variantId" text NOT NULL,
	"quantity" integer NOT NULL,
	"priceCents" integer NOT NULL,
	"titleSnapshot" text,
	"createdAt" timestamp(3) DEFAULT CURRENT_TIMESTAMP NOT NULL
);
--> statement-breakpoint
CREATE TABLE "Referral" (
	"id" text PRIMARY KEY,
	"referralCodeId" text NOT NULL,
	"referredCustomerId" text NOT NULL,
	"firstOrderId" text,
	"rewardGrantedAt" timestamp(3),
	"createdAt" timestamp(3) DEFAULT CURRENT_TIMESTAMP NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ReferralCode" (
	"id" text PRIMARY KEY,
	"customerId" text NOT NULL,
	"code" text NOT NULL,
	"createdAt" timestamp(3) DEFAULT CURRENT_TIMESTAMP NOT NULL
);
--> statement-breakpoint
CREATE TABLE "Refund" (
	"id" text PRIMARY KEY,
	"orderId" text NOT NULL,
	"amountCents" integer NOT NULL,
	"reason" text,
	"status" text DEFAULT 'pending' NOT NULL,
	"providerRefundId" text,
	"createdAt" timestamp(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"updatedAt" timestamp(3) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "Return" (
	"id" text PRIMARY KEY,
	"orderId" text NOT NULL,
	"customerId" text,
	"status" text DEFAULT 'requested' NOT NULL,
	"reason" text,
	"resolution" text,
	"storeCreditCents" integer,
	"exchangeOrderId" text,
	"createdAt" timestamp(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"updatedAt" timestamp(3) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ReturnLine" (
	"id" text PRIMARY KEY,
	"returnId" text NOT NULL,
	"orderLineId" text NOT NULL,
	"quantity" integer NOT NULL,
	"restocked" boolean DEFAULT false NOT NULL,
	"createdAt" timestamp(3) DEFAULT CURRENT_TIMESTAMP NOT NULL
);
--> statement-breakpoint
CREATE TABLE "Review" (
	"id" text PRIMARY KEY,
	"productId" text NOT NULL,
	"customerId" text NOT NULL,
	"rating" integer NOT NULL,
	"title" text,
	"body" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"verifiedPurchase" boolean DEFAULT false NOT NULL,
	"createdAt" timestamp(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"updatedAt" timestamp(3) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "RolePermission" (
	"id" text PRIMARY KEY,
	"role" "Role" NOT NULL,
	"resource" text NOT NULL,
	"action" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "SalesChannel" (
	"id" text PRIMARY KEY,
	"name" text NOT NULL,
	"handle" text NOT NULL,
	"domain" text,
	"isDefault" boolean DEFAULT false NOT NULL,
	"currency" text DEFAULT 'USD' NOT NULL,
	"locale" text DEFAULT 'en' NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"createdAt" timestamp(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"updatedAt" timestamp(3) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ScheduledExport" (
	"id" text PRIMARY KEY,
	"label" text NOT NULL,
	"exportType" text NOT NULL,
	"filtersJson" text,
	"schedule" text NOT NULL,
	"recipientEmail" text,
	"lastRunAt" timestamp(3),
	"active" boolean DEFAULT true NOT NULL,
	"createdAt" timestamp(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"updatedAt" timestamp(3) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "Session" (
	"id" text PRIMARY KEY,
	"token" text NOT NULL,
	"userId" text NOT NULL,
	"expiresAt" timestamp(3) NOT NULL,
	"ipAddress" text,
	"userAgent" text,
	"createdAt" timestamp(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"updatedAt" timestamp(3) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "Setting" (
	"id" text PRIMARY KEY,
	"key" text NOT NULL,
	"value" text NOT NULL,
	"createdAt" timestamp(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"updatedAt" timestamp(3) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "Shipment" (
	"id" text PRIMARY KEY,
	"orderId" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"carrier" text,
	"trackingNumber" text,
	"trackingUrl" text,
	"shippedAt" timestamp(3),
	"deliveredAt" timestamp(3),
	"createdAt" timestamp(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"updatedAt" timestamp(3) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ShipmentLine" (
	"id" text PRIMARY KEY,
	"shipmentId" text NOT NULL,
	"orderLineId" text NOT NULL,
	"quantity" integer NOT NULL,
	"createdAt" timestamp(3) DEFAULT CURRENT_TIMESTAMP NOT NULL
);
--> statement-breakpoint
CREATE TABLE "Slug" (
	"id" text PRIMARY KEY,
	"entityType" text NOT NULL,
	"entityId" text NOT NULL,
	"locale" text NOT NULL,
	"slug" text NOT NULL,
	"canonical" boolean DEFAULT true NOT NULL,
	"createdAt" timestamp(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"updatedAt" timestamp(3) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "StoreCreditLedger" (
	"id" text PRIMARY KEY,
	"customerId" text NOT NULL,
	"amountCents" integer NOT NULL,
	"balanceAfterCents" integer NOT NULL,
	"reason" text,
	"referenceType" text,
	"referenceId" text,
	"createdAt" timestamp(3) DEFAULT CURRENT_TIMESTAMP NOT NULL
);
--> statement-breakpoint
CREATE TABLE "Subscription" (
	"id" text PRIMARY KEY,
	"customerId" text NOT NULL,
	"planId" text NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"externalSubscriptionId" text,
	"currentPeriodEnd" timestamp(3),
	"createdAt" timestamp(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"updatedAt" timestamp(3) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "SubscriptionPlan" (
	"id" text PRIMARY KEY,
	"name" text NOT NULL,
	"variantId" text,
	"interval" text NOT NULL,
	"intervalCount" integer DEFAULT 1 NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"createdAt" timestamp(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"updatedAt" timestamp(3) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "TaxClass" (
	"id" text PRIMARY KEY,
	"name" text NOT NULL,
	"code" text NOT NULL,
	"rate" double precision DEFAULT 0 NOT NULL,
	"createdAt" timestamp(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"updatedAt" timestamp(3) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "Translation" (
	"id" text PRIMARY KEY,
	"entityType" text NOT NULL,
	"entityId" text NOT NULL,
	"locale" text NOT NULL,
	"field" text NOT NULL,
	"value" text NOT NULL,
	"createdAt" timestamp(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"updatedAt" timestamp(3) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "TwoFactor" (
	"id" text PRIMARY KEY,
	"userId" text NOT NULL,
	"secret" text NOT NULL,
	"backupCodes" text NOT NULL,
	"verified" boolean DEFAULT true NOT NULL,
	"failedVerificationCount" integer DEFAULT 0 NOT NULL,
	"lockedUntil" timestamp(3),
	"createdAt" timestamp(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"updatedAt" timestamp(3) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "User" (
	"id" text PRIMARY KEY,
	"email" text NOT NULL,
	"emailVerified" boolean DEFAULT false NOT NULL,
	"name" text,
	"image" text,
	"twoFactorEnabled" boolean DEFAULT false NOT NULL,
	"role" "Role" DEFAULT 'staff'::"Role" NOT NULL,
	"createdAt" timestamp(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"updatedAt" timestamp(3) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "VariantOptionValue" (
	"id" text PRIMARY KEY,
	"variantId" text NOT NULL,
	"optionValueId" text NOT NULL,
	"createdAt" timestamp(3) DEFAULT CURRENT_TIMESTAMP NOT NULL
);
--> statement-breakpoint
CREATE TABLE "VariantPrice" (
	"id" text PRIMARY KEY,
	"variantId" text NOT NULL,
	"currency" text NOT NULL,
	"priceCents" integer NOT NULL,
	"comparePriceCents" integer,
	"createdAt" timestamp(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"updatedAt" timestamp(3) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "Verification" (
	"id" text PRIMARY KEY,
	"identifier" text NOT NULL,
	"value" text NOT NULL,
	"expiresAt" timestamp(3) NOT NULL,
	"createdAt" timestamp(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"updatedAt" timestamp(3) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "WebhookDelivery" (
	"id" text PRIMARY KEY,
	"subscriptionId" text NOT NULL,
	"event" text NOT NULL,
	"payload" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"lastAttemptAt" timestamp(3),
	"responseStatus" integer,
	"responseBody" text,
	"error" text,
	"createdAt" timestamp(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"updatedAt" timestamp(3) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "WebhookEvent" (
	"id" text PRIMARY KEY,
	"provider" text NOT NULL,
	"eventId" text NOT NULL,
	"type" text NOT NULL,
	"payload" text NOT NULL,
	"processedAt" timestamp(3),
	"createdAt" timestamp(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"updatedAt" timestamp(3) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "WebhookSubscription" (
	"id" text PRIMARY KEY,
	"label" text,
	"url" text NOT NULL,
	"events" text NOT NULL,
	"secret" text NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"createdAt" timestamp(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"updatedAt" timestamp(3) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "Wishlist" (
	"id" text PRIMARY KEY,
	"customerId" text NOT NULL,
	"name" text DEFAULT 'Default' NOT NULL,
	"isDefault" boolean DEFAULT true NOT NULL,
	"createdAt" timestamp(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"updatedAt" timestamp(3) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "WishlistItem" (
	"id" text PRIMARY KEY,
	"wishlistId" text NOT NULL,
	"variantId" text NOT NULL,
	"createdAt" timestamp(3) DEFAULT CURRENT_TIMESTAMP NOT NULL
);
--> statement-breakpoint
CREATE INDEX "AbandonedCartSend_cartId_idx" ON "AbandonedCartSend" ("cartId");--> statement-breakpoint
CREATE UNIQUE INDEX "AbandonedCartSend_cartId_sequenceId_key" ON "AbandonedCartSend" ("cartId","sequenceId");--> statement-breakpoint
CREATE UNIQUE INDEX "AbandonedCartSequence_stepNumber_key" ON "AbandonedCartSequence" ("stepNumber");--> statement-breakpoint
CREATE INDEX "Account_userId_idx" ON "Account" ("userId");--> statement-breakpoint
CREATE UNIQUE INDEX "Account_providerId_accountId_key" ON "Account" ("providerId","accountId");--> statement-breakpoint
CREATE INDEX "Address_customerId_idx" ON "Address" ("customerId");--> statement-breakpoint
CREATE UNIQUE INDEX "ApiKey_keyHash_key" ON "ApiKey" ("keyHash");--> statement-breakpoint
CREATE INDEX "ApiKey_keyHash_idx" ON "ApiKey" ("keyHash");--> statement-breakpoint
CREATE INDEX "AuditLog_actorId_idx" ON "AuditLog" ("actorId");--> statement-breakpoint
CREATE INDEX "AuditLog_entityType_entityId_idx" ON "AuditLog" ("entityType","entityId");--> statement-breakpoint
CREATE INDEX "AuditLog_action_idx" ON "AuditLog" ("action");--> statement-breakpoint
CREATE INDEX "AuditLog_createdAt_idx" ON "AuditLog" ("createdAt");--> statement-breakpoint
CREATE INDEX "BackInStockSubscription_variantId_notifiedAt_idx" ON "BackInStockSubscription" ("variantId","notifiedAt");--> statement-breakpoint
CREATE UNIQUE INDEX "BackInStockSubscription_variantId_email_key" ON "BackInStockSubscription" ("variantId","email");--> statement-breakpoint
CREATE INDEX "BundleItem_bundleProductId_idx" ON "BundleItem" ("bundleProductId");--> statement-breakpoint
CREATE UNIQUE INDEX "BundleItem_bundleProductId_componentVariantId_key" ON "BundleItem" ("bundleProductId","componentVariantId");--> statement-breakpoint
CREATE INDEX "CampaignDelivery_campaignId_status_idx" ON "CampaignDelivery" ("campaignId","status");--> statement-breakpoint
CREATE UNIQUE INDEX "CampaignDelivery_campaignId_customerId_key" ON "CampaignDelivery" ("campaignId","customerId");--> statement-breakpoint
CREATE UNIQUE INDEX "Cart_token_key" ON "Cart" ("token");--> statement-breakpoint
CREATE INDEX "Cart_customerId_idx" ON "Cart" ("customerId");--> statement-breakpoint
CREATE INDEX "Cart_salesChannelId_idx" ON "Cart" ("salesChannelId");--> statement-breakpoint
CREATE INDEX "Cart_token_idx" ON "Cart" ("token");--> statement-breakpoint
CREATE INDEX "CartLine_cartId_idx" ON "CartLine" ("cartId");--> statement-breakpoint
CREATE INDEX "Category_parentId_idx" ON "Category" ("parentId");--> statement-breakpoint
CREATE INDEX "ChannelPriceOverride_variantId_idx" ON "ChannelPriceOverride" ("variantId");--> statement-breakpoint
CREATE UNIQUE INDEX "ChannelPriceOverride_channelId_variantId_currency_key" ON "ChannelPriceOverride" ("channelId","variantId","currency");--> statement-breakpoint
CREATE INDEX "ChannelProduct_channelId_published_idx" ON "ChannelProduct" ("channelId","published");--> statement-breakpoint
CREATE UNIQUE INDEX "ChannelProduct_channelId_productId_key" ON "ChannelProduct" ("channelId","productId");--> statement-breakpoint
CREATE INDEX "CheckoutSession_cartId_idx" ON "CheckoutSession" ("cartId");--> statement-breakpoint
CREATE INDEX "CheckoutSession_customerId_idx" ON "CheckoutSession" ("customerId");--> statement-breakpoint
CREATE UNIQUE INDEX "Collection_handle_key" ON "Collection" ("handle");--> statement-breakpoint
CREATE INDEX "Collection_collectionType_idx" ON "Collection" ("collectionType");--> statement-breakpoint
CREATE INDEX "CollectionProduct_productId_idx" ON "CollectionProduct" ("productId");--> statement-breakpoint
CREATE UNIQUE INDEX "CollectionProduct_collectionId_productId_key" ON "CollectionProduct" ("collectionId","productId");--> statement-breakpoint
CREATE INDEX "Company_name_idx" ON "Company" ("name");--> statement-breakpoint
CREATE INDEX "CompanyMember_customerId_idx" ON "CompanyMember" ("customerId");--> statement-breakpoint
CREATE UNIQUE INDEX "CompanyMember_companyId_customerId_key" ON "CompanyMember" ("companyId","customerId");--> statement-breakpoint
CREATE UNIQUE INDEX "Customer_email_key" ON "Customer" ("email");--> statement-breakpoint
CREATE INDEX "Customer_email_idx" ON "Customer" ("email");--> statement-breakpoint
CREATE INDEX "CustomerAccount_customerId_idx" ON "CustomerAccount" ("customerId");--> statement-breakpoint
CREATE UNIQUE INDEX "CustomerAccount_providerId_accountId_key" ON "CustomerAccount" ("providerId","accountId");--> statement-breakpoint
CREATE UNIQUE INDEX "CustomerGroup_handle_key" ON "CustomerGroup" ("handle");--> statement-breakpoint
CREATE INDEX "CustomerGroupMember_customerId_idx" ON "CustomerGroupMember" ("customerId");--> statement-breakpoint
CREATE UNIQUE INDEX "CustomerGroupMember_customerGroupId_customerId_key" ON "CustomerGroupMember" ("customerGroupId","customerId");--> statement-breakpoint
CREATE UNIQUE INDEX "CustomerSession_token_key" ON "CustomerSession" ("token");--> statement-breakpoint
CREATE INDEX "CustomerSession_customerId_token_idx" ON "CustomerSession" ("customerId","token");--> statement-breakpoint
CREATE UNIQUE INDEX "CustomerTwoFactor_customerId_key" ON "CustomerTwoFactor" ("customerId");--> statement-breakpoint
CREATE INDEX "CustomerTwoFactor_customerId_idx" ON "CustomerTwoFactor" ("customerId");--> statement-breakpoint
CREATE INDEX "CustomerVerification_identifier_idx" ON "CustomerVerification" ("identifier");--> statement-breakpoint
CREATE INDEX "DigitalAsset_productId_idx" ON "DigitalAsset" ("productId");--> statement-breakpoint
CREATE UNIQUE INDEX "Discount_code_key" ON "Discount" ("code");--> statement-breakpoint
CREATE INDEX "Discount_automatic_active_idx" ON "Discount" ("automatic","active");--> statement-breakpoint
CREATE INDEX "Discount_customerGroupId_idx" ON "Discount" ("customerGroupId");--> statement-breakpoint
CREATE INDEX "ExportRun_scheduledExportId_idx" ON "ExportRun" ("scheduledExportId");--> statement-breakpoint
CREATE INDEX "ExportRun_status_idx" ON "ExportRun" ("status");--> statement-breakpoint
CREATE INDEX "ExportRun_createdAt_idx" ON "ExportRun" ("createdAt");--> statement-breakpoint
CREATE UNIQUE INDEX "GiftCard_code_key" ON "GiftCard" ("code");--> statement-breakpoint
CREATE INDEX "GiftCard_customerId_idx" ON "GiftCard" ("customerId");--> statement-breakpoint
CREATE INDEX "GiftCard_status_idx" ON "GiftCard" ("status");--> statement-breakpoint
CREATE INDEX "GiftCardRedemption_giftCardId_idx" ON "GiftCardRedemption" ("giftCardId");--> statement-breakpoint
CREATE INDEX "GiftCardRedemption_orderId_idx" ON "GiftCardRedemption" ("orderId");--> statement-breakpoint
CREATE INDEX "InventoryLevel_variantId_idx" ON "InventoryLevel" ("variantId");--> statement-breakpoint
CREATE INDEX "InventoryLevel_locationId_idx" ON "InventoryLevel" ("locationId");--> statement-breakpoint
CREATE UNIQUE INDEX "InventoryLevel_variantId_locationId_key" ON "InventoryLevel" ("variantId","locationId");--> statement-breakpoint
CREATE UNIQUE INDEX "Location_code_key" ON "Location" ("code");--> statement-breakpoint
CREATE INDEX "LoyaltyTransaction_customerId_idx" ON "LoyaltyTransaction" ("customerId");--> statement-breakpoint
CREATE INDEX "LoyaltyTransaction_referenceType_referenceId_idx" ON "LoyaltyTransaction" ("referenceType","referenceId");--> statement-breakpoint
CREATE INDEX "MarketingCampaign_segmentId_idx" ON "MarketingCampaign" ("segmentId");--> statement-breakpoint
CREATE INDEX "MarketingCampaign_status_idx" ON "MarketingCampaign" ("status");--> statement-breakpoint
CREATE UNIQUE INDEX "Menu_handle_key" ON "Menu" ("handle");--> statement-breakpoint
CREATE INDEX "MenuItem_menuId_idx" ON "MenuItem" ("menuId");--> statement-breakpoint
CREATE INDEX "MenuItem_parentId_idx" ON "MenuItem" ("parentId");--> statement-breakpoint
CREATE UNIQUE INDEX "Order_orderNumber_key" ON "Order" ("orderNumber");--> statement-breakpoint
CREATE INDEX "Order_customerId_idx" ON "Order" ("customerId");--> statement-breakpoint
CREATE INDEX "Order_pickupLocationId_idx" ON "Order" ("pickupLocationId");--> statement-breakpoint
CREATE INDEX "Order_salesChannelId_idx" ON "Order" ("salesChannelId");--> statement-breakpoint
CREATE INDEX "Order_orderNumber_idx" ON "Order" ("orderNumber");--> statement-breakpoint
CREATE INDEX "Order_status_idx" ON "Order" ("status");--> statement-breakpoint
CREATE INDEX "OrderDiscount_orderId_idx" ON "OrderDiscount" ("orderId");--> statement-breakpoint
CREATE INDEX "OrderDiscount_discountId_idx" ON "OrderDiscount" ("discountId");--> statement-breakpoint
CREATE INDEX "OrderLine_orderId_idx" ON "OrderLine" ("orderId");--> statement-breakpoint
CREATE INDEX "Page_status_idx" ON "Page" ("status");--> statement-breakpoint
CREATE INDEX "Page_publishedAt_idx" ON "Page" ("publishedAt");--> statement-breakpoint
CREATE INDEX "PluginData_pluginId_idx" ON "PluginData" ("pluginId");--> statement-breakpoint
CREATE UNIQUE INDEX "PluginData_pluginId_key_key" ON "PluginData" ("pluginId","key");--> statement-breakpoint
CREATE UNIQUE INDEX "PosOrder_orderId_key" ON "PosOrder" ("orderId");--> statement-breakpoint
CREATE INDEX "PosOrder_posSessionId_idx" ON "PosOrder" ("posSessionId");--> statement-breakpoint
CREATE INDEX "PosSession_staffId_idx" ON "PosSession" ("staffId");--> statement-breakpoint
CREATE INDEX "PosSession_locationId_idx" ON "PosSession" ("locationId");--> statement-breakpoint
CREATE INDEX "PriceList_customerGroupId_idx" ON "PriceList" ("customerGroupId");--> statement-breakpoint
CREATE INDEX "PriceList_currency_active_idx" ON "PriceList" ("currency","active");--> statement-breakpoint
CREATE INDEX "PriceListEntry_variantId_idx" ON "PriceListEntry" ("variantId");--> statement-breakpoint
CREATE UNIQUE INDEX "PriceListEntry_priceListId_variantId_minQuantity_key" ON "PriceListEntry" ("priceListId","variantId","minQuantity");--> statement-breakpoint
CREATE INDEX "ProductAttribute_productId_idx" ON "ProductAttribute" ("productId");--> statement-breakpoint
CREATE INDEX "ProductAttribute_name_idx" ON "ProductAttribute" ("name");--> statement-breakpoint
CREATE INDEX "ProductAttributeValue_attributeId_idx" ON "ProductAttributeValue" ("attributeId");--> statement-breakpoint
CREATE INDEX "ProductCategory_categoryId_idx" ON "ProductCategory" ("categoryId");--> statement-breakpoint
CREATE UNIQUE INDEX "ProductCategory_productId_categoryId_key" ON "ProductCategory" ("productId","categoryId");--> statement-breakpoint
CREATE INDEX "ProductMedia_mediaId_idx" ON "ProductMedia" ("mediaId");--> statement-breakpoint
CREATE UNIQUE INDEX "ProductMedia_productId_mediaId_key" ON "ProductMedia" ("productId","mediaId");--> statement-breakpoint
CREATE INDEX "ProductOption_productId_idx" ON "ProductOption" ("productId");--> statement-breakpoint
CREATE INDEX "ProductOptionValue_optionId_idx" ON "ProductOptionValue" ("optionId");--> statement-breakpoint
CREATE INDEX "ProductRelation_relatedId_idx" ON "ProductRelation" ("relatedId");--> statement-breakpoint
CREATE UNIQUE INDEX "ProductRelation_productId_relatedId_relationType_key" ON "ProductRelation" ("productId","relatedId","relationType");--> statement-breakpoint
CREATE UNIQUE INDEX "ProductTag_name_key" ON "ProductTag" ("name");--> statement-breakpoint
CREATE INDEX "ProductTagAssignment_tagId_idx" ON "ProductTagAssignment" ("tagId");--> statement-breakpoint
CREATE UNIQUE INDEX "ProductTagAssignment_productId_tagId_key" ON "ProductTagAssignment" ("productId","tagId");--> statement-breakpoint
CREATE INDEX "ProductVariant_productId_idx" ON "ProductVariant" ("productId");--> statement-breakpoint
CREATE INDEX "ProductVariant_sku_idx" ON "ProductVariant" ("sku");--> statement-breakpoint
CREATE INDEX "ProductVariant_taxClassId_idx" ON "ProductVariant" ("taxClassId");--> statement-breakpoint
CREATE UNIQUE INDEX "Quote_quoteNumber_key" ON "Quote" ("quoteNumber");--> statement-breakpoint
CREATE UNIQUE INDEX "Quote_orderId_key" ON "Quote" ("orderId");--> statement-breakpoint
CREATE INDEX "Quote_companyId_idx" ON "Quote" ("companyId");--> statement-breakpoint
CREATE INDEX "Quote_customerId_idx" ON "Quote" ("customerId");--> statement-breakpoint
CREATE INDEX "Quote_status_idx" ON "Quote" ("status");--> statement-breakpoint
CREATE INDEX "QuoteLine_quoteId_idx" ON "QuoteLine" ("quoteId");--> statement-breakpoint
CREATE INDEX "QuoteLine_variantId_idx" ON "QuoteLine" ("variantId");--> statement-breakpoint
CREATE UNIQUE INDEX "Referral_referredCustomerId_key" ON "Referral" ("referredCustomerId");--> statement-breakpoint
CREATE INDEX "Referral_referralCodeId_idx" ON "Referral" ("referralCodeId");--> statement-breakpoint
CREATE UNIQUE INDEX "ReferralCode_customerId_key" ON "ReferralCode" ("customerId");--> statement-breakpoint
CREATE UNIQUE INDEX "ReferralCode_code_key" ON "ReferralCode" ("code");--> statement-breakpoint
CREATE INDEX "Refund_orderId_idx" ON "Refund" ("orderId");--> statement-breakpoint
CREATE INDEX "Return_orderId_idx" ON "Return" ("orderId");--> statement-breakpoint
CREATE INDEX "Return_customerId_idx" ON "Return" ("customerId");--> statement-breakpoint
CREATE INDEX "Return_status_idx" ON "Return" ("status");--> statement-breakpoint
CREATE INDEX "ReturnLine_returnId_idx" ON "ReturnLine" ("returnId");--> statement-breakpoint
CREATE INDEX "ReturnLine_orderLineId_idx" ON "ReturnLine" ("orderLineId");--> statement-breakpoint
CREATE INDEX "Review_productId_status_idx" ON "Review" ("productId","status");--> statement-breakpoint
CREATE INDEX "Review_status_idx" ON "Review" ("status");--> statement-breakpoint
CREATE UNIQUE INDEX "Review_productId_customerId_key" ON "Review" ("productId","customerId");--> statement-breakpoint
CREATE INDEX "RolePermission_role_idx" ON "RolePermission" ("role");--> statement-breakpoint
CREATE UNIQUE INDEX "RolePermission_role_resource_action_key" ON "RolePermission" ("role","resource","action");--> statement-breakpoint
CREATE UNIQUE INDEX "SalesChannel_handle_key" ON "SalesChannel" ("handle");--> statement-breakpoint
CREATE UNIQUE INDEX "SalesChannel_domain_key" ON "SalesChannel" ("domain");--> statement-breakpoint
CREATE UNIQUE INDEX "Session_token_key" ON "Session" ("token");--> statement-breakpoint
CREATE INDEX "Session_userId_token_idx" ON "Session" ("userId","token");--> statement-breakpoint
CREATE UNIQUE INDEX "Setting_key_key" ON "Setting" ("key");--> statement-breakpoint
CREATE INDEX "Shipment_orderId_idx" ON "Shipment" ("orderId");--> statement-breakpoint
CREATE INDEX "ShipmentLine_shipmentId_idx" ON "ShipmentLine" ("shipmentId");--> statement-breakpoint
CREATE INDEX "ShipmentLine_orderLineId_idx" ON "ShipmentLine" ("orderLineId");--> statement-breakpoint
CREATE UNIQUE INDEX "Slug_slug_key" ON "Slug" ("slug");--> statement-breakpoint
CREATE INDEX "Slug_entityType_entityId_idx" ON "Slug" ("entityType","entityId");--> statement-breakpoint
CREATE UNIQUE INDEX "Slug_entityType_entityId_locale_key" ON "Slug" ("entityType","entityId","locale");--> statement-breakpoint
CREATE INDEX "StoreCreditLedger_customerId_idx" ON "StoreCreditLedger" ("customerId");--> statement-breakpoint
CREATE INDEX "StoreCreditLedger_referenceType_referenceId_idx" ON "StoreCreditLedger" ("referenceType","referenceId");--> statement-breakpoint
CREATE INDEX "Subscription_customerId_idx" ON "Subscription" ("customerId");--> statement-breakpoint
CREATE INDEX "Subscription_planId_idx" ON "Subscription" ("planId");--> statement-breakpoint
CREATE INDEX "Subscription_status_idx" ON "Subscription" ("status");--> statement-breakpoint
CREATE INDEX "SubscriptionPlan_variantId_idx" ON "SubscriptionPlan" ("variantId");--> statement-breakpoint
CREATE UNIQUE INDEX "TaxClass_code_key" ON "TaxClass" ("code");--> statement-breakpoint
CREATE INDEX "Translation_entityType_entityId_idx" ON "Translation" ("entityType","entityId");--> statement-breakpoint
CREATE UNIQUE INDEX "Translation_entityType_entityId_locale_field_key" ON "Translation" ("entityType","entityId","locale","field");--> statement-breakpoint
CREATE UNIQUE INDEX "TwoFactor_userId_key" ON "TwoFactor" ("userId");--> statement-breakpoint
CREATE INDEX "TwoFactor_userId_idx" ON "TwoFactor" ("userId");--> statement-breakpoint
CREATE UNIQUE INDEX "User_email_key" ON "User" ("email");--> statement-breakpoint
CREATE INDEX "User_email_idx" ON "User" ("email");--> statement-breakpoint
CREATE INDEX "VariantOptionValue_optionValueId_idx" ON "VariantOptionValue" ("optionValueId");--> statement-breakpoint
CREATE UNIQUE INDEX "VariantOptionValue_variantId_optionValueId_key" ON "VariantOptionValue" ("variantId","optionValueId");--> statement-breakpoint
CREATE INDEX "VariantPrice_variantId_idx" ON "VariantPrice" ("variantId");--> statement-breakpoint
CREATE UNIQUE INDEX "VariantPrice_variantId_currency_key" ON "VariantPrice" ("variantId","currency");--> statement-breakpoint
CREATE INDEX "Verification_identifier_idx" ON "Verification" ("identifier");--> statement-breakpoint
CREATE INDEX "WebhookDelivery_subscriptionId_idx" ON "WebhookDelivery" ("subscriptionId");--> statement-breakpoint
CREATE INDEX "WebhookDelivery_status_idx" ON "WebhookDelivery" ("status");--> statement-breakpoint
CREATE INDEX "WebhookDelivery_event_idx" ON "WebhookDelivery" ("event");--> statement-breakpoint
CREATE INDEX "WebhookEvent_provider_idx" ON "WebhookEvent" ("provider");--> statement-breakpoint
CREATE UNIQUE INDEX "WebhookEvent_provider_eventId_key" ON "WebhookEvent" ("provider","eventId");--> statement-breakpoint
CREATE INDEX "Wishlist_customerId_idx" ON "Wishlist" ("customerId");--> statement-breakpoint
CREATE INDEX "WishlistItem_wishlistId_idx" ON "WishlistItem" ("wishlistId");--> statement-breakpoint
CREATE UNIQUE INDEX "WishlistItem_wishlistId_variantId_key" ON "WishlistItem" ("wishlistId","variantId");--> statement-breakpoint
ALTER TABLE "AbandonedCartSend" ADD CONSTRAINT "AbandonedCartSend_sequenceId_fkey" FOREIGN KEY ("sequenceId") REFERENCES "AbandonedCartSequence"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "Account" ADD CONSTRAINT "Account_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "Address" ADD CONSTRAINT "Address_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "BackInStockSubscription" ADD CONSTRAINT "BackInStockSubscription_variantId_fkey" FOREIGN KEY ("variantId") REFERENCES "ProductVariant"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "BackInStockSubscription" ADD CONSTRAINT "BackInStockSubscription_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE SET NULL ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "BundleItem" ADD CONSTRAINT "BundleItem_bundleProductId_fkey" FOREIGN KEY ("bundleProductId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "BundleItem" ADD CONSTRAINT "BundleItem_componentVariantId_fkey" FOREIGN KEY ("componentVariantId") REFERENCES "ProductVariant"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "CampaignDelivery" ADD CONSTRAINT "CampaignDelivery_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "MarketingCampaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "CampaignDelivery" ADD CONSTRAINT "CampaignDelivery_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "Cart" ADD CONSTRAINT "Cart_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE SET NULL ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "Cart" ADD CONSTRAINT "Cart_salesChannelId_fkey" FOREIGN KEY ("salesChannelId") REFERENCES "SalesChannel"("id") ON DELETE SET NULL ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "CartLine" ADD CONSTRAINT "CartLine_cartId_fkey" FOREIGN KEY ("cartId") REFERENCES "Cart"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "CartLine" ADD CONSTRAINT "CartLine_variantId_fkey" FOREIGN KEY ("variantId") REFERENCES "ProductVariant"("id") ON DELETE SET NULL ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "Category" ADD CONSTRAINT "Category_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "Category"("id") ON DELETE SET NULL ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "ChannelPriceOverride" ADD CONSTRAINT "ChannelPriceOverride_channelId_fkey" FOREIGN KEY ("channelId") REFERENCES "SalesChannel"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "ChannelPriceOverride" ADD CONSTRAINT "ChannelPriceOverride_variantId_fkey" FOREIGN KEY ("variantId") REFERENCES "ProductVariant"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "ChannelProduct" ADD CONSTRAINT "ChannelProduct_channelId_fkey" FOREIGN KEY ("channelId") REFERENCES "SalesChannel"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "ChannelProduct" ADD CONSTRAINT "ChannelProduct_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "CheckoutSession" ADD CONSTRAINT "CheckoutSession_cartId_fkey" FOREIGN KEY ("cartId") REFERENCES "Cart"("id") ON DELETE RESTRICT ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "CheckoutSession" ADD CONSTRAINT "CheckoutSession_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE SET NULL ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "CheckoutSession" ADD CONSTRAINT "CheckoutSession_salesChannelId_fkey" FOREIGN KEY ("salesChannelId") REFERENCES "SalesChannel"("id") ON DELETE SET NULL ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "CollectionProduct" ADD CONSTRAINT "CollectionProduct_collectionId_fkey" FOREIGN KEY ("collectionId") REFERENCES "Collection"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "CollectionProduct" ADD CONSTRAINT "CollectionProduct_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "CompanyMember" ADD CONSTRAINT "CompanyMember_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "CompanyMember" ADD CONSTRAINT "CompanyMember_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "CustomerAccount" ADD CONSTRAINT "CustomerAccount_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "CustomerGroupMember" ADD CONSTRAINT "CustomerGroupMember_customerGroupId_fkey" FOREIGN KEY ("customerGroupId") REFERENCES "CustomerGroup"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "CustomerGroupMember" ADD CONSTRAINT "CustomerGroupMember_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "CustomerSession" ADD CONSTRAINT "CustomerSession_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "CustomerTwoFactor" ADD CONSTRAINT "CustomerTwoFactor_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "DigitalAsset" ADD CONSTRAINT "DigitalAsset_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "ExportRun" ADD CONSTRAINT "ExportRun_scheduledExportId_fkey" FOREIGN KEY ("scheduledExportId") REFERENCES "ScheduledExport"("id") ON DELETE SET NULL ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "GiftCard" ADD CONSTRAINT "GiftCard_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE SET NULL ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "GiftCardRedemption" ADD CONSTRAINT "GiftCardRedemption_giftCardId_fkey" FOREIGN KEY ("giftCardId") REFERENCES "GiftCard"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "GiftCardRedemption" ADD CONSTRAINT "GiftCardRedemption_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE SET NULL ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "InventoryLevel" ADD CONSTRAINT "InventoryLevel_variantId_fkey" FOREIGN KEY ("variantId") REFERENCES "ProductVariant"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "InventoryLevel" ADD CONSTRAINT "InventoryLevel_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "Location"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "LoyaltyTransaction" ADD CONSTRAINT "LoyaltyTransaction_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "MarketingCampaign" ADD CONSTRAINT "MarketingCampaign_segmentId_fkey" FOREIGN KEY ("segmentId") REFERENCES "MarketingSegment"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "MenuItem" ADD CONSTRAINT "MenuItem_menuId_fkey" FOREIGN KEY ("menuId") REFERENCES "Menu"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "MenuItem" ADD CONSTRAINT "MenuItem_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "MenuItem"("id") ON DELETE SET NULL ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "MenuItem" ADD CONSTRAINT "MenuItem_pageId_fkey" FOREIGN KEY ("pageId") REFERENCES "Page"("id") ON DELETE SET NULL ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "MenuItem" ADD CONSTRAINT "MenuItem_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "Category"("id") ON DELETE SET NULL ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "Order" ADD CONSTRAINT "Order_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE SET NULL ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "Order" ADD CONSTRAINT "Order_salesChannelId_fkey" FOREIGN KEY ("salesChannelId") REFERENCES "SalesChannel"("id") ON DELETE SET NULL ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "Order" ADD CONSTRAINT "Order_pickupLocationId_fkey" FOREIGN KEY ("pickupLocationId") REFERENCES "Location"("id") ON DELETE SET NULL ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "OrderDiscount" ADD CONSTRAINT "OrderDiscount_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "OrderDiscount" ADD CONSTRAINT "OrderDiscount_discountId_fkey" FOREIGN KEY ("discountId") REFERENCES "Discount"("id") ON DELETE RESTRICT ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "OrderLine" ADD CONSTRAINT "OrderLine_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "OrderLine" ADD CONSTRAINT "OrderLine_variantId_fkey" FOREIGN KEY ("variantId") REFERENCES "ProductVariant"("id") ON DELETE SET NULL ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "PosOrder" ADD CONSTRAINT "PosOrder_posSessionId_fkey" FOREIGN KEY ("posSessionId") REFERENCES "PosSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "PosOrder" ADD CONSTRAINT "PosOrder_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE SET NULL ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "PosSession" ADD CONSTRAINT "PosSession_staffId_fkey" FOREIGN KEY ("staffId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "PosSession" ADD CONSTRAINT "PosSession_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "Location"("id") ON DELETE SET NULL ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "PriceList" ADD CONSTRAINT "PriceList_customerGroupId_fkey" FOREIGN KEY ("customerGroupId") REFERENCES "CustomerGroup"("id") ON DELETE SET NULL ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "PriceListEntry" ADD CONSTRAINT "PriceListEntry_priceListId_fkey" FOREIGN KEY ("priceListId") REFERENCES "PriceList"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "PriceListEntry" ADD CONSTRAINT "PriceListEntry_variantId_fkey" FOREIGN KEY ("variantId") REFERENCES "ProductVariant"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "ProductAttribute" ADD CONSTRAINT "ProductAttribute_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "ProductAttributeValue" ADD CONSTRAINT "ProductAttributeValue_attributeId_fkey" FOREIGN KEY ("attributeId") REFERENCES "ProductAttribute"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "ProductCategory" ADD CONSTRAINT "ProductCategory_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "ProductCategory" ADD CONSTRAINT "ProductCategory_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "Category"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "ProductMedia" ADD CONSTRAINT "ProductMedia_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "ProductMedia" ADD CONSTRAINT "ProductMedia_mediaId_fkey" FOREIGN KEY ("mediaId") REFERENCES "Media"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "ProductOption" ADD CONSTRAINT "ProductOption_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "ProductOptionValue" ADD CONSTRAINT "ProductOptionValue_optionId_fkey" FOREIGN KEY ("optionId") REFERENCES "ProductOption"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "ProductRelation" ADD CONSTRAINT "ProductRelation_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "ProductRelation" ADD CONSTRAINT "ProductRelation_relatedId_fkey" FOREIGN KEY ("relatedId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "ProductTagAssignment" ADD CONSTRAINT "ProductTagAssignment_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "ProductTagAssignment" ADD CONSTRAINT "ProductTagAssignment_tagId_fkey" FOREIGN KEY ("tagId") REFERENCES "ProductTag"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "ProductVariant" ADD CONSTRAINT "ProductVariant_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "ProductVariant" ADD CONSTRAINT "ProductVariant_taxClassId_fkey" FOREIGN KEY ("taxClassId") REFERENCES "TaxClass"("id") ON DELETE SET NULL ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "Quote" ADD CONSTRAINT "Quote_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "Quote" ADD CONSTRAINT "Quote_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE SET NULL ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "Quote" ADD CONSTRAINT "Quote_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE SET NULL ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "QuoteLine" ADD CONSTRAINT "QuoteLine_quoteId_fkey" FOREIGN KEY ("quoteId") REFERENCES "Quote"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "QuoteLine" ADD CONSTRAINT "QuoteLine_variantId_fkey" FOREIGN KEY ("variantId") REFERENCES "ProductVariant"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "Referral" ADD CONSTRAINT "Referral_referralCodeId_fkey" FOREIGN KEY ("referralCodeId") REFERENCES "ReferralCode"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "Referral" ADD CONSTRAINT "Referral_referredCustomerId_fkey" FOREIGN KEY ("referredCustomerId") REFERENCES "Customer"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "ReferralCode" ADD CONSTRAINT "ReferralCode_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "Refund" ADD CONSTRAINT "Refund_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "Return" ADD CONSTRAINT "Return_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "Return" ADD CONSTRAINT "Return_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE SET NULL ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "ReturnLine" ADD CONSTRAINT "ReturnLine_returnId_fkey" FOREIGN KEY ("returnId") REFERENCES "Return"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "ReturnLine" ADD CONSTRAINT "ReturnLine_orderLineId_fkey" FOREIGN KEY ("orderLineId") REFERENCES "OrderLine"("id") ON DELETE RESTRICT ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "Review" ADD CONSTRAINT "Review_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "Review" ADD CONSTRAINT "Review_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "Session" ADD CONSTRAINT "Session_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "Shipment" ADD CONSTRAINT "Shipment_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "ShipmentLine" ADD CONSTRAINT "ShipmentLine_shipmentId_fkey" FOREIGN KEY ("shipmentId") REFERENCES "Shipment"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "ShipmentLine" ADD CONSTRAINT "ShipmentLine_orderLineId_fkey" FOREIGN KEY ("orderLineId") REFERENCES "OrderLine"("id") ON DELETE RESTRICT ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "StoreCreditLedger" ADD CONSTRAINT "StoreCreditLedger_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "Subscription" ADD CONSTRAINT "Subscription_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "Subscription" ADD CONSTRAINT "Subscription_planId_fkey" FOREIGN KEY ("planId") REFERENCES "SubscriptionPlan"("id") ON DELETE RESTRICT ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "SubscriptionPlan" ADD CONSTRAINT "SubscriptionPlan_variantId_fkey" FOREIGN KEY ("variantId") REFERENCES "ProductVariant"("id") ON DELETE SET NULL ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "TwoFactor" ADD CONSTRAINT "TwoFactor_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "VariantOptionValue" ADD CONSTRAINT "VariantOptionValue_variantId_fkey" FOREIGN KEY ("variantId") REFERENCES "ProductVariant"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "VariantOptionValue" ADD CONSTRAINT "VariantOptionValue_optionValueId_fkey" FOREIGN KEY ("optionValueId") REFERENCES "ProductOptionValue"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "VariantPrice" ADD CONSTRAINT "VariantPrice_variantId_fkey" FOREIGN KEY ("variantId") REFERENCES "ProductVariant"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "WebhookDelivery" ADD CONSTRAINT "WebhookDelivery_subscriptionId_fkey" FOREIGN KEY ("subscriptionId") REFERENCES "WebhookSubscription"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "Wishlist" ADD CONSTRAINT "Wishlist_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "WishlistItem" ADD CONSTRAINT "WishlistItem_wishlistId_fkey" FOREIGN KEY ("wishlistId") REFERENCES "Wishlist"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "WishlistItem" ADD CONSTRAINT "WishlistItem_variantId_fkey" FOREIGN KEY ("variantId") REFERENCES "ProductVariant"("id") ON DELETE CASCADE ON UPDATE CASCADE;