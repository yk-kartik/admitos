CREATE TABLE "admitos_referral_codes" (
  "user_id" text PRIMARY KEY NOT NULL REFERENCES "auth_user"("id") ON DELETE CASCADE,
  "code" varchar(16) NOT NULL UNIQUE,
  "created_at" timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE "admitos_referral_invites" (
  "id" text PRIMARY KEY NOT NULL,
  "referrer_user_id" text NOT NULL REFERENCES "auth_user"("id") ON DELETE CASCADE,
  "invited_email" text NOT NULL,
  "invitee_user_id" text UNIQUE REFERENCES "auth_user"("id") ON DELETE SET NULL,
  "status" text NOT NULL DEFAULT 'PENDING',
  "reward_tokens" integer NOT NULL DEFAULT 1000,
  "qualified_at" timestamptz,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "admitos_referral_status_check" CHECK ("status" IN ('PENDING','QUALIFIED','REJECTED')),
  CONSTRAINT "admitos_referral_reward_check" CHECK ("reward_tokens" = 1000),
  CONSTRAINT "admitos_referral_email_lower_check" CHECK ("invited_email" = lower("invited_email"))
);
CREATE UNIQUE INDEX "admitos_referral_invites_email_unique" ON "admitos_referral_invites" ("invited_email");
CREATE INDEX "admitos_referral_invites_referrer_idx" ON "admitos_referral_invites" ("referrer_user_id","created_at" DESC);
CREATE TABLE "workspace_token_ledger" (
  "id" text PRIMARY KEY NOT NULL,
  "user_id" text NOT NULL REFERENCES "auth_user"("id") ON DELETE CASCADE,
  "entry_type" text NOT NULL,
  "amount" integer NOT NULL,
  "source" text NOT NULL,
  "source_ref" text NOT NULL,
  "description" text NOT NULL,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "workspace_token_ledger_type_check" CHECK ("entry_type" IN ('CREDIT','DEBIT')),
  CONSTRAINT "workspace_token_ledger_amount_check" CHECK ("amount" > 0),
  CONSTRAINT "workspace_token_ledger_source_check" CHECK ("source" IN ('REFERRAL','PACKAGE_PURCHASE','WORKSPACE_USAGE','ADMIN_ADJUSTMENT'))
);
CREATE UNIQUE INDEX "workspace_token_ledger_source_ref_unique" ON "workspace_token_ledger" ("source","source_ref");
CREATE INDEX "workspace_token_ledger_user_created_idx" ON "workspace_token_ledger" ("user_id","created_at" DESC);
