CREATE TABLE `ship_settings` (
	`account_id` text PRIMARY KEY NOT NULL,
	`mode` text DEFAULT 'classic' NOT NULL,
	`set_up_at` integer,
	`new_repos` text DEFAULT 'asked' NOT NULL,
	`mine` text DEFAULT 'repository' NOT NULL,
	`fix_findings` integer DEFAULT true NOT NULL,
	`fix_checks` integer DEFAULT true NOT NULL,
	`fix_drafts` integer DEFAULT false NOT NULL,
	`updated_at` integer,
	`created_at` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL,
	FOREIGN KEY (`account_id`) REFERENCES `accounts`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
ALTER TABLE `review_repos` ADD `ship_level` text DEFAULT 'asked' NOT NULL;--> statement-breakpoint
ALTER TABLE `review_repos` ADD `ship_checks` integer DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE `review_repos` ADD `ship_conflicts` integer DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE `review_repos` ADD `ship_drafts` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `review_repos` ADD `ship_runs_for` text;--> statement-breakpoint
ALTER TABLE `review_repos` ADD `ship_excluded` text;