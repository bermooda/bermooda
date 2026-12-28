CREATE TABLE "JobSchedule" (
	"id" text PRIMARY KEY,
	"name" text NOT NULL,
	"nextRunAt" timestamp(3) NOT NULL,
	"createdAt" timestamp(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"updatedAt" timestamp(3) NOT NULL
);
--> statement-breakpoint
ALTER TABLE "ScheduledExport" ADD COLUMN "nextRunAt" timestamp(3);--> statement-breakpoint
CREATE UNIQUE INDEX "JobSchedule_name_key" ON "JobSchedule" ("name");