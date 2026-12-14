CREATE TABLE "auth_failed_login_attempts" (
  "email_hash" text PRIMARY KEY NOT NULL,
  "attempts" integer NOT NULL DEFAULT 0,
  "window_expires_at" timestamptz NOT NULL,
  "reset_email_sent_at" timestamptz,
  "updated_at" timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX "auth_failed_login_attempts_expiry_idx" ON "auth_failed_login_attempts" ("window_expires_at");
