CREATE TABLE IF NOT EXISTS "application_entitlement_ledger" (
  "id" text PRIMARY KEY NOT NULL,
  "user_id" text NOT NULL REFERENCES "auth_user"("id") ON DELETE CASCADE,
  "entry_type" text NOT NULL,
  "amount" integer NOT NULL,
  "source" text NOT NULL,
  "source_ref" text NOT NULL,
  "description" text NOT NULL,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "application_entitlement_type_check" CHECK ("entry_type" IN ('CREDIT','DEBIT')),
  CONSTRAINT "application_entitlement_amount_check" CHECK ("amount" > 0),
  CONSTRAINT "application_entitlement_source_check" CHECK ("source" IN ('PACKAGE_PURCHASE','APPLICATION_SUBMISSION','ADMIN_ADJUSTMENT'))
);
CREATE UNIQUE INDEX IF NOT EXISTS "application_entitlement_source_ref_unique" ON "application_entitlement_ledger" ("source","source_ref");
CREATE INDEX IF NOT EXISTS "application_entitlement_user_created_idx" ON "application_entitlement_ledger" ("user_id","created_at" DESC);
