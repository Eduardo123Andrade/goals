ALTER TABLE `goals` ADD `due_date` text;--> statement-breakpoint
ALTER TABLE `goals` ADD `early_bonus` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX `logs_one_early_bonus_per_goal` ON `logs` (`goal_id`) WHERE kind = 'early_bonus';