CREATE TABLE "mail_agent_conversations" (
  "id" text PRIMARY KEY NOT NULL,
  "user_id" text NOT NULL REFERENCES "auth_user"("id") ON DELETE CASCADE,
  "title" text NOT NULL DEFAULT 'New automation',
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX "mail_agent_conversations_user_updated_idx" ON "mail_agent_conversations" ("user_id", "updated_at");

CREATE TABLE "mail_agent_messages" (
  "id" text PRIMARY KEY NOT NULL,
  "conversation_id" text NOT NULL REFERENCES "mail_agent_conversations"("id") ON DELETE CASCADE,
  "role" text NOT NULL,
  "content_ciphertext" text NOT NULL,
  "citations" jsonb NOT NULL DEFAULT '[]'::jsonb,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "mail_agent_messages_role_check" CHECK ("role" IN ('user','assistant'))
);
--> statement-breakpoint
CREATE INDEX "mail_agent_messages_conversation_created_idx" ON "mail_agent_messages" ("conversation_id", "created_at");

CREATE TABLE "mail_campaigns" (
  "id" text PRIMARY KEY NOT NULL,
  "user_id" text NOT NULL REFERENCES "auth_user"("id") ON DELETE CASCADE,
  "conversation_id" text REFERENCES "mail_agent_conversations"("id") ON DELETE SET NULL,
  "name" text NOT NULL,
  "objective" text NOT NULL,
  "status" text NOT NULL DEFAULT 'draft',
  "preview_choice" text,
  "sender_account_id" text REFERENCES "mail_accounts"("id") ON DELETE SET NULL,
  "followups_enabled" boolean NOT NULL DEFAULT false,
  "followup_settings" jsonb,
  "settings" jsonb NOT NULL DEFAULT '{}'::jsonb,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "mail_campaigns_status_check" CHECK ("status" IN ('draft','researching','awaiting_preview_choice','awaiting_send_choice','queued','sending','paused','completed','failed','cancelled')),
  CONSTRAINT "mail_campaigns_preview_choice_check" CHECK ("preview_choice" IS NULL OR "preview_choice" IN ('preview','send_direct'))
);
--> statement-breakpoint
CREATE INDEX "mail_campaigns_user_created_idx" ON "mail_campaigns" ("user_id", "created_at");
--> statement-breakpoint
CREATE INDEX "mail_campaigns_status_idx" ON "mail_campaigns" ("status");

CREATE TABLE "mail_campaign_recipients" (
  "id" text PRIMARY KEY NOT NULL,
  "campaign_id" text NOT NULL REFERENCES "mail_campaigns"("id") ON DELETE CASCADE,
  "university_name" text NOT NULL,
  "country" text,
  "official_website" text,
  "department" text,
  "email" text NOT NULL,
  "contact_url" text,
  "source_url" text NOT NULL,
  "verification_status" text NOT NULL DEFAULT 'unverified',
  "status" text NOT NULL DEFAULT 'researched',
  "subject_ciphertext" text,
  "body_ciphertext" text,
  "provider_message_id" text,
  "attempts" integer NOT NULL DEFAULT 0,
  "sent_at" timestamptz,
  "replied_at" timestamptz,
  "failure_reason" text,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "mail_campaign_recipients_verification_check" CHECK ("verification_status" IN ('verified','unverified','conflicting','stale')),
  CONSTRAINT "mail_campaign_recipients_status_check" CHECK ("status" IN ('researched','drafted','queued','sent','failed','replied','unsubscribed','suppressed'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX "mail_campaign_recipients_campaign_email_idx" ON "mail_campaign_recipients" ("campaign_id", "email");
--> statement-breakpoint
CREATE INDEX "mail_campaign_recipients_campaign_status_idx" ON "mail_campaign_recipients" ("campaign_id", "status");

CREATE TABLE "mail_agent_events" (
  "id" text PRIMARY KEY NOT NULL,
  "user_id" text NOT NULL REFERENCES "auth_user"("id") ON DELETE CASCADE,
  "conversation_id" text REFERENCES "mail_agent_conversations"("id") ON DELETE CASCADE,
  "campaign_id" text REFERENCES "mail_campaigns"("id") ON DELETE CASCADE,
  "event_type" text NOT NULL,
  "message" text NOT NULL,
  "metadata" jsonb NOT NULL DEFAULT '{}'::jsonb,
  "created_at" timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX "mail_agent_events_conversation_created_idx" ON "mail_agent_events" ("conversation_id", "created_at");
--> statement-breakpoint
CREATE INDEX "mail_agent_events_campaign_created_idx" ON "mail_agent_events" ("campaign_id", "created_at");
