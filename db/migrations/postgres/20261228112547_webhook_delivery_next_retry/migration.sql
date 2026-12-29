ALTER TABLE "WebhookDelivery" ADD COLUMN "nextRetryAt" timestamp(3);--> statement-breakpoint
CREATE INDEX "WebhookDelivery_nextRetryAt_idx" ON "WebhookDelivery" ("nextRetryAt");--> statement-breakpoint
CREATE INDEX "WebhookDelivery_createdAt_idx" ON "WebhookDelivery" ("createdAt");