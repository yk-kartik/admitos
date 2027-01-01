CREATE TABLE IF NOT EXISTS "institution_catalogue_sync_lock" (
  "id" integer PRIMARY KEY NOT NULL,
  "token" text NOT NULL,
  "lease_until" timestamptz NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "university_course_catalogue_lock" (
  "id" integer PRIMARY KEY NOT NULL,
  "token" text NOT NULL,
  "lease_until" timestamptz NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "university_course_catalogue_meta" (
  "key" text PRIMARY KEY NOT NULL,
  "value" text NOT NULL,
  "created_at" timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "institution_profile_enrichment_sync_lock" (
  "id" integer PRIMARY KEY NOT NULL,
  "token" text NOT NULL,
  "lease_until" timestamptz NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "institution_profile_enrichment" (
  "institution_key" text PRIMARY KEY NOT NULL REFERENCES "institution_catalogue"("openalex_id") ON DELETE CASCADE,
  "status" text NOT NULL DEFAULT 'pending',
  "attempt_count" integer NOT NULL DEFAULT 0,
  "next_attempt_at" timestamptz,
  "last_attempt_at" timestamptz,
  "data" jsonb NOT NULL DEFAULT '{}'::jsonb,
  "last_error" text,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "institution_profile_enrichment_queue_idx"
  ON "institution_profile_enrichment" ("status", "next_attempt_at", "updated_at");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "institution_course_catalogue_records" (
  "id" bigserial PRIMARY KEY,
  "institution_key" text NOT NULL REFERENCES "institution_catalogue"("openalex_id") ON DELETE CASCADE,
  "study_level" text NOT NULL DEFAULT 'other',
  "course_key" text NOT NULL,
  "title" text NOT NULL,
  "source_url" text NOT NULL,
  "description" text,
  "qualification" text,
  "duration" text,
  "metadata" jsonb NOT NULL DEFAULT '{}'::jsonb,
  "last_seen_at" timestamptz NOT NULL DEFAULT now(),
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "institution_course_catalogue_records_institution_key_course_key_key" UNIQUE ("institution_key", "course_key")
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "institution_course_catalogue_institution_idx"
  ON "institution_course_catalogue_records" ("institution_key", "study_level", "title");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "account_retention_notices" (
  "id" text PRIMARY KEY NOT NULL DEFAULT gen_random_uuid()::text,
  "user_id" text NOT NULL REFERENCES "auth_user"("id") ON DELETE CASCADE,
  "notice_type" text NOT NULL,
  "last_activity_at" timestamptz NOT NULL,
  "sent_at" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "account_retention_notices_type_check" CHECK ("notice_type" IN ('30_day', '14_day', '3_day')),
  CONSTRAINT "account_retention_notices_user_id_notice_type_last_activity_at_key" UNIQUE ("user_id", "notice_type", "last_activity_at")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "mail_agent_preferences" (
  "user_id" text PRIMARY KEY NOT NULL REFERENCES "auth_user"("id") ON DELETE CASCADE,
  "retention_days" integer NOT NULL DEFAULT 90,
  "updated_at" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "mail_agent_preferences_retention_days_check" CHECK ("retention_days" IN (7, 30, 90, 180, 365))
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "student_hub_items" (
  "id" text PRIMARY KEY NOT NULL,
  "user_id" text NOT NULL,
  "author_name" text,
  "kind" text NOT NULL,
  "title" text NOT NULL,
  "body" text,
  "metadata" jsonb NOT NULL DEFAULT '{}'::jsonb,
  "moderation_status" text NOT NULL DEFAULT 'approved',
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "student_hub_items_kind_check" CHECK ("kind" IN ('life_task', 'life_goal', 'life_expense', 'community_post')),
  CONSTRAINT "student_hub_items_moderation_status_check" CHECK ("moderation_status" IN ('pending', 'approved', 'hidden'))
);
--> statement-breakpoint
ALTER TABLE "student_hub_items"
  ADD COLUMN IF NOT EXISTS "moderation_status" text NOT NULL DEFAULT 'approved'
  CHECK ("moderation_status" IN ('pending', 'approved', 'hidden'));
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "student_hub_items_user_kind_idx"
  ON "student_hub_items" ("user_id", "kind", "created_at" DESC);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "student_hub_items_community_idx"
  ON "student_hub_items" ("kind", "created_at" DESC);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "student_hub_comments" (
  "id" text PRIMARY KEY NOT NULL,
  "post_id" text NOT NULL REFERENCES "student_hub_items"("id") ON DELETE CASCADE,
  "user_id" text NOT NULL,
  "author_name" text,
  "body" text NOT NULL,
  "moderation_status" text NOT NULL DEFAULT 'approved',
  "created_at" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "student_hub_comments_moderation_status_check" CHECK ("moderation_status" IN ('pending', 'approved', 'hidden'))
);
--> statement-breakpoint
ALTER TABLE "student_hub_comments"
  ADD COLUMN IF NOT EXISTS "moderation_status" text NOT NULL DEFAULT 'approved'
  CHECK ("moderation_status" IN ('pending', 'approved', 'hidden'));
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "student_hub_comments_post_idx"
  ON "student_hub_comments" ("post_id", "created_at" ASC);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "student_hub_reactions" (
  "post_id" text NOT NULL REFERENCES "student_hub_items"("id") ON DELETE CASCADE,
  "user_id" text NOT NULL,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "student_hub_reactions_pkey" PRIMARY KEY ("post_id", "user_id")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "support_tickets" (
  "id" text PRIMARY KEY NOT NULL,
  "user_id" text NOT NULL REFERENCES "auth_user"("id") ON DELETE CASCADE,
  "user_email" text NOT NULL,
  "category" text NOT NULL,
  "subject" text NOT NULL,
  "description" text NOT NULL,
  "status" text NOT NULL DEFAULT 'new',
  "admin_response" text,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "support_tickets_category_check" CHECK ("category" IN ('account','applications','universities','payments','technical','other')),
  CONSTRAINT "support_tickets_status_check" CHECK ("status" IN ('new','in_progress','waiting_on_user','resolved'))
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "support_tickets_user_created_idx"
  ON "support_tickets" ("user_id", "created_at" DESC);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "support_tickets_status_created_idx"
  ON "support_tickets" ("status", "created_at" DESC);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "profile_documents" (
  "id" text PRIMARY KEY NOT NULL,
  "user_id" text NOT NULL REFERENCES "auth_user"("id") ON DELETE CASCADE,
  "filename" text NOT NULL,
  "mime_type" text NOT NULL,
  "size_bytes" integer NOT NULL,
  "encrypted_content" text NOT NULL,
  "created_at" timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "profile_documents_user_idx"
  ON "profile_documents" ("user_id", "created_at" DESC);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "mail_agent_token_usage" (
  "user_id" text NOT NULL REFERENCES "auth_user"("id") ON DELETE CASCADE,
  "month_start" date NOT NULL,
  "input_tokens" integer NOT NULL DEFAULT 0,
  "output_tokens" integer NOT NULL DEFAULT 0,
  "request_count" integer NOT NULL DEFAULT 0,
  "estimated_requests" integer NOT NULL DEFAULT 0,
  "updated_at" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "mail_agent_token_usage_pkey" PRIMARY KEY ("user_id", "month_start")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "community_submissions" (
  "id" text PRIMARY KEY NOT NULL,
  "type" text NOT NULL,
  "university_name" text NOT NULL,
  "country" text,
  "submitter_name" text,
  "submitter_email" text,
  "feedback" text,
  "status" text NOT NULL DEFAULT 'new',
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "community_submissions_type_check" CHECK ("type" IN ('university_request', 'feedback')),
  CONSTRAINT "community_submissions_status_check" CHECK ("status" IN ('new', 'reviewing', 'approved', 'rejected'))
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "community_submissions_type_status_idx"
  ON "community_submissions" ("type", "status");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "community_submissions_created_idx"
  ON "community_submissions" ("created_at" DESC);
--> statement-breakpoint
ALTER TABLE "university_course_catalogue_records"
  ADD COLUMN IF NOT EXISTS "parser_version" integer NOT NULL DEFAULT 9;
