CREATE TABLE `logs` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`goal_id` text NOT NULL,
	`date` text NOT NULL,
	`kind` text NOT NULL,
	`amount` integer NOT NULL,
	`position` integer,
	`points` integer NOT NULL,
	`note` text,
	`created_at` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`goal_id`) REFERENCES `goals`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `logs_goal_idx` ON `logs` (`goal_id`);--> statement-breakpoint
CREATE INDEX `logs_user_date_idx` ON `logs` (`user_id`,`date`);--> statement-breakpoint
CREATE UNIQUE INDEX `logs_one_bonus_per_goal` ON `logs` (`goal_id`) WHERE kind = 'bonus';