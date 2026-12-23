CREATE TABLE "admitos_money_admin_audit" (
  "id" text PRIMARY KEY NOT NULL,
  "transaction_id" text NOT NULL REFERENCES "admitos_money_transactions"("id") ON DELETE RESTRICT,
  "admin_user_id" text NOT NULL REFERENCES "auth_user"("id") ON DELETE RESTRICT,
  "action" text NOT NULL,
  "reason" text NOT NULL,
  "previous_status" text NOT NULL,
  "new_status" text NOT NULL,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "admitos_money_admin_audit_action_check" CHECK ("action" IN ('approve','reject')),
  CONSTRAINT "admitos_money_admin_audit_reason_check" CHECK (length("reason") BETWEEN 8 AND 500)
);
CREATE INDEX "admitos_money_admin_audit_transaction_idx" ON "admitos_money_admin_audit" ("transaction_id","created_at" DESC);
CREATE INDEX "admitos_money_admin_audit_admin_idx" ON "admitos_money_admin_audit" ("admin_user_id","created_at" DESC);
