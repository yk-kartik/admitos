CREATE TABLE IF NOT EXISTS "auth_failed_login_ip_attempts" (
  "email_hash" text NOT NULL,
  "ip_hash" text NOT NULL,
  "attempts" integer NOT NULL DEFAULT 0,
  "window_expires_at" timestamptz NOT NULL,
  "reset_email_sent_at" timestamptz,
  "updated_at" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "auth_failed_login_ip_attempts_pk" PRIMARY KEY ("email_hash", "ip_hash")
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "auth_failed_login_ip_attempts_expiry_idx"
  ON "auth_failed_login_ip_attempts" ("window_expires_at");
