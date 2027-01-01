CREATE EXTENSION IF NOT EXISTS "pg_trgm";
--> statement-breakpoint
ALTER TABLE "admitos_referral_invites" DROP CONSTRAINT IF EXISTS "admitos_referral_reward_check";
--> statement-breakpoint
ALTER TABLE "university_course_catalogue_records" ALTER COLUMN "parser_version" SET DEFAULT 10;
--> statement-breakpoint
ALTER TABLE "application_fields" ADD COLUMN IF NOT EXISTS "required" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
ALTER TABLE "applications" ADD COLUMN IF NOT EXISTS "human_reviewed" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
ALTER TABLE "institution_catalogue" ADD COLUMN IF NOT EXISTS "image_url" text;
--> statement-breakpoint
ALTER TABLE "institution_catalogue" ADD COLUMN IF NOT EXISTS "image_thumbnail_url" text;
--> statement-breakpoint
ALTER TABLE "university_course_catalogue_sync" ADD COLUMN IF NOT EXISTS "failed_url_counts" jsonb DEFAULT '{}'::jsonb NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "institution_course_catalogue_records_title_trgm_idx" ON "institution_course_catalogue_records" USING gin ("title" gin_trgm_ops);
--> statement-breakpoint
ALTER TABLE "admitos_referral_invites" ADD CONSTRAINT "admitos_referral_reward_check" CHECK ("admitos_referral_invites"."reward_tokens" > 0 AND "admitos_referral_invites"."reward_tokens" <= 100000);