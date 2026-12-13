CREATE TABLE "mail_accounts" (
  "id" text PRIMARY KEY NOT NULL,
  "user_id" text NOT NULL REFERENCES "auth_user"("id") ON DELETE CASCADE,
  "provider" text NOT NULL DEFAULT 'google',
  "email" text NOT NULL,
  "access_token_ciphertext" text NOT NULL,
  "refresh_token_ciphertext" text,
  "token_expires_at" timestamptz,
  "scope" text NOT NULL,
  "status" text NOT NULL DEFAULT 'connected',
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "mail_accounts_provider_check" CHECK ("provider" IN ('google')),
  CONSTRAINT "mail_accounts_status_check" CHECK ("status" IN ('connected','reauth_required','disconnected'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX "mail_accounts_user_provider_email_idx" ON "mail_accounts" ("user_id","provider","email");
--> statement-breakpoint
CREATE INDEX "mail_accounts_user_idx" ON "mail_accounts" ("user_id");

CREATE TABLE "mail_threads" (
  "id" text PRIMARY KEY NOT NULL,
  "account_id" text NOT NULL REFERENCES "mail_accounts"("id") ON DELETE CASCADE,
  "provider_thread_id" text NOT NULL,
  "subject" text NOT NULL DEFAULT '(no subject)',
  "snippet" text NOT NULL DEFAULT '',
  "participants" jsonb NOT NULL DEFAULT '[]'::jsonb,
  "last_message_at" timestamptz,
  "category" text NOT NULL DEFAULT 'unclassified',
  "is_read" boolean NOT NULL DEFAULT false,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE UNIQUE INDEX "mail_threads_account_provider_id_idx" ON "mail_threads" ("account_id","provider_thread_id");
--> statement-breakpoint
CREATE INDEX "mail_threads_account_last_message_idx" ON "mail_threads" ("account_id","last_message_at");

CREATE TABLE "mail_messages" (
  "id" text PRIMARY KEY NOT NULL,
  "thread_id" text NOT NULL REFERENCES "mail_threads"("id") ON DELETE CASCADE,
  "provider_message_id" text NOT NULL,
  "direction" text NOT NULL,
  "from_address" text NOT NULL DEFAULT '',
  "to_addresses" jsonb NOT NULL DEFAULT '[]'::jsonb,
  "subject" text NOT NULL DEFAULT '',
  "body_ciphertext" text NOT NULL DEFAULT '',
  "received_at" timestamptz,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "mail_messages_direction_check" CHECK ("direction" IN ('inbound','outbound'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX "mail_messages_thread_provider_id_idx" ON "mail_messages" ("thread_id","provider_message_id");

CREATE TABLE "mail_drafts" (
  "id" text PRIMARY KEY NOT NULL,
  "user_id" text NOT NULL REFERENCES "auth_user"("id") ON DELETE CASCADE,
  "thread_id" text NOT NULL REFERENCES "mail_threads"("id") ON DELETE CASCADE,
  "subject" text NOT NULL DEFAULT '',
  "body_ciphertext" text NOT NULL,
  "status" text NOT NULL DEFAULT 'draft',
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "mail_drafts_status_check" CHECK ("status" IN ('draft','sent','discarded'))
);
--> statement-breakpoint
CREATE INDEX "mail_drafts_user_idx" ON "mail_drafts" ("user_id");
