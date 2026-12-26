CREATE TABLE "mail_agent_token_usage_events" (
  "id" text PRIMARY KEY NOT NULL,
  "user_id" text NOT NULL REFERENCES "auth_user"("id") ON DELETE CASCADE,
  "conversation_id" text REFERENCES "mail_agent_conversations"("id") ON DELETE SET NULL,
  "input_tokens" integer NOT NULL DEFAULT 0,
  "output_tokens" integer NOT NULL DEFAULT 0,
  "estimated" boolean NOT NULL DEFAULT false,
  "model" text NOT NULL,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "mail_agent_token_usage_events_input_check" CHECK ("input_tokens" >= 0),
  CONSTRAINT "mail_agent_token_usage_events_output_check" CHECK ("output_tokens" >= 0)
);
CREATE INDEX "mail_agent_token_usage_events_user_created_idx"
  ON "mail_agent_token_usage_events" ("user_id", "created_at" DESC);
