ALTER TABLE `Order` ADD `checkoutSessionId` text;--> statement-breakpoint
CREATE UNIQUE INDEX `Order_checkoutSessionId_key` ON `Order` (`checkoutSessionId`);