ALTER TABLE `review_repos` ADD `ship_merge` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `ship_settings` ADD `merge_mine` integer DEFAULT false NOT NULL;