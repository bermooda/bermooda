ALTER TABLE `WebhookDelivery` ADD `nextRetryAt` DATETIME;--> statement-breakpoint
CREATE INDEX `WebhookDelivery_nextRetryAt_idx` ON `WebhookDelivery` (`nextRetryAt`);--> statement-breakpoint
CREATE INDEX `WebhookDelivery_createdAt_idx` ON `WebhookDelivery` (`createdAt`);