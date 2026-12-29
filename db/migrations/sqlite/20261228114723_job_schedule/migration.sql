CREATE TABLE `JobSchedule` (
	`id` text PRIMARY KEY,
	`name` text NOT NULL,
	`nextRunAt` DATETIME NOT NULL,
	`createdAt` DATETIME DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updatedAt` DATETIME NOT NULL
);
--> statement-breakpoint
ALTER TABLE `ScheduledExport` ADD `nextRunAt` DATETIME;--> statement-breakpoint
CREATE UNIQUE INDEX `JobSchedule_name_key` ON `JobSchedule` (`name`);