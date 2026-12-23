CREATE TABLE "admitos_money_transactions" (
"id" text PRIMARY KEY NOT NULL,
"user_id" text NOT NULL REFERENCES "auth_user"("id") ON DELETE CASCADE,
"application_id" text REFERENCES "applications"("id") ON DELETE SET NULL,
"kind" text NOT NULL,
"status" text NOT NULL DEFAULT 'PENDING',
"amount_minor" bigint NOT NULL,
"currency" varchar(3) NOT NULL,
"title" text NOT NULL,
"reference" text,
"destination_url" text,
"metadata" jsonb NOT NULL DEFAULT '{}'::jsonb,
"created_at" timestamptz NOT NULL DEFAULT now(),
"updated_at" timestamptz NOT NULL DEFAULT now(),
CONSTRAINT "admitos_money_kind_check" CHECK ("kind" IN ('TOP_UP','TOKEN_PURCHASE','DONATION','UNIVERSITY_FEE','REFUND')),
CONSTRAINT "admitos_money_status_check" CHECK ("status" IN ('PENDING','REPORTED','CONFIRMED','FAILED','CANCELLED')),
CONSTRAINT "admitos_money_amount_check" CHECK ("amount_minor" > 0),
CONSTRAINT "admitos_money_currency_check" CHECK ("currency" ~ '^[A-Z]{3}$')
);
CREATE INDEX "admitos_money_transactions_user_created_idx" ON "admitos_money_transactions" ("user_id","created_at" DESC);
CREATE INDEX "admitos_money_transactions_application_idx" ON "admitos_money_transactions" ("application_id");
CREATE TABLE "admitos_money_ledger" (
"id" text PRIMARY KEY NOT NULL,
"user_id" text NOT NULL REFERENCES "auth_user"("id") ON DELETE CASCADE,
"transaction_id" text NOT NULL UNIQUE REFERENCES "admitos_money_transactions"("id") ON DELETE RESTRICT,
"entry_type" text NOT NULL,
"amount_minor" bigint NOT NULL,
"currency" varchar(3) NOT NULL,
"created_at" timestamptz NOT NULL DEFAULT now(),
CONSTRAINT "admitos_money_ledger_type_check" CHECK ("entry_type" IN ('CREDIT','DEBIT')),
CONSTRAINT "admitos_money_ledger_amount_check" CHECK ("amount_minor" > 0),
CONSTRAINT "admitos_money_ledger_currency_check" CHECK ("currency" ~ '^[A-Z]{3}$')
);
CREATE INDEX "admitos_money_ledger_user_currency_idx" ON "admitos_money_ledger" ("user_id","currency");