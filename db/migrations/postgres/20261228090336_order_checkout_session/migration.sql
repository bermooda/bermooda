ALTER TABLE "Order" ADD COLUMN "checkoutSessionId" text;--> statement-breakpoint
CREATE UNIQUE INDEX "Order_checkoutSessionId_key" ON "Order" ("checkoutSessionId");