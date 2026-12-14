CREATE TABLE "auth_failed_login_attempts" (
  "email_hash" text PRIMARY KEY NOT NULL,
  "attempts" integer NOT NULL DEFAULT 0,
  "window_expires_at" timestamptz NOT NULL,
  "reset_email_sent_at" timestamptz,
  "updated_at" timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX "auth_failed_login_attempts_expiry_idx" ON "auth_failed_login_attempts" ("window_expires_at");

--> statement-breakpoint
CREATE TABLE "auth_secondary_storage" (
  "key" text PRIMARY KEY NOT NULL,
  "value" text NOT NULL,
  "expires_at" timestamptz,
  "updated_at" timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX "auth_secondary_storage_expiry_idx" ON "auth_secondary_storage" ("expires_at");
--> statement-breakpoint
CREATE TABLE "rate_limit_buckets" (
  "bucket_key" text PRIMARY KEY NOT NULL,
  "count" integer NOT NULL DEFAULT 0,
  "reset_at" timestamptz NOT NULL,
  "updated_at" timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX "rate_limit_buckets_reset_idx" ON "rate_limit_buckets" ("reset_at");
