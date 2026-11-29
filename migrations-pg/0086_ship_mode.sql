CREATE TABLE "ship_settings" (
	"account_id" text PRIMARY KEY NOT NULL,
	"mode" text DEFAULT 'classic' NOT NULL,
	"set_up_at" bigint,
	"new_repos" text DEFAULT 'asked' NOT NULL,
	"mine" text DEFAULT 'repository' NOT NULL,
	"fix_findings" bigint DEFAULT 1 NOT NULL,
	"fix_checks" bigint DEFAULT 1 NOT NULL,
	"fix_drafts" bigint DEFAULT 0 NOT NULL,
	"updated_at" bigint,
	"created_at" bigint DEFAULT (floor(extract(epoch from clock_timestamp()) * 1000)::bigint) NOT NULL
);
--> statement-breakpoint
ALTER TABLE "review_repos" ADD COLUMN "ship_level" text DEFAULT 'asked' NOT NULL;--> statement-breakpoint
ALTER TABLE "review_repos" ADD COLUMN "ship_checks" bigint DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "review_repos" ADD COLUMN "ship_conflicts" bigint DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "review_repos" ADD COLUMN "ship_drafts" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "review_repos" ADD COLUMN "ship_runs_for" text;--> statement-breakpoint
ALTER TABLE "review_repos" ADD COLUMN "ship_excluded" text;--> statement-breakpoint
ALTER TABLE "ship_settings" ADD CONSTRAINT "ship_settings_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;