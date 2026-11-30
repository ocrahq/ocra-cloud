ALTER TABLE "review_repos" ADD COLUMN "ship_merge" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "ship_settings" ADD COLUMN "merge_mine" bigint DEFAULT 0 NOT NULL;