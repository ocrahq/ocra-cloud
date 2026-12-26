CREATE TABLE "review_test_plans" (
	"id" text PRIMARY KEY NOT NULL,
	"account_id" text NOT NULL,
	"review_id" text NOT NULL,
	"repository" text NOT NULL,
	"pr_number" bigint NOT NULL,
	"head" text NOT NULL,
	"base" text NOT NULL,
	"evidence" text NOT NULL,
	"decisions" text NOT NULL,
	"revision" bigint DEFAULT 0 NOT NULL,
	"created_at" bigint DEFAULT (floor(extract(epoch from clock_timestamp()) * 1000)::bigint) NOT NULL
);
--> statement-breakpoint
ALTER TABLE "review_test_plans" ADD CONSTRAINT "review_test_plans_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "review_test_plans" ADD CONSTRAINT "review_test_plans_review_id_reviews_id_fk" FOREIGN KEY ("review_id") REFERENCES "public"."reviews"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "review_test_plans_review" ON "review_test_plans" USING btree ("review_id");--> statement-breakpoint
CREATE INDEX "review_test_plans_recent" ON "review_test_plans" USING btree ("account_id","repository","created_at");--> statement-breakpoint
CREATE INDEX "review_test_plans_pull" ON "review_test_plans" USING btree ("account_id","repository","pr_number","head","base","created_at");