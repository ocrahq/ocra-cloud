CREATE TABLE `review_test_plans` (
	`id` text PRIMARY KEY NOT NULL,
	`account_id` text NOT NULL,
	`review_id` text NOT NULL,
	`repository` text NOT NULL,
	`pr_number` integer NOT NULL,
	`head` text NOT NULL,
	`base` text NOT NULL,
	`evidence` text NOT NULL,
	`decisions` text NOT NULL,
	`revision` integer DEFAULT 0 NOT NULL,
	`created_at` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL,
	FOREIGN KEY (`account_id`) REFERENCES `accounts`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`review_id`) REFERENCES `reviews`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `review_test_plans_review` ON `review_test_plans` (`review_id`);--> statement-breakpoint
CREATE INDEX `review_test_plans_recent` ON `review_test_plans` (`account_id`,`repository`,`created_at`);--> statement-breakpoint
CREATE INDEX `review_test_plans_pull` ON `review_test_plans` (`account_id`,`repository`,`pr_number`,`head`,`base`,`created_at`);