ALTER TABLE "admitos_money_transactions"
  ADD COLUMN "cashfree_order_id" text,
  ADD COLUMN "cashfree_payment_id" text,
  ADD COLUMN "cashfree_payment_status" text,
  ADD COLUMN "cashfree_payment_time" timestamptz;

CREATE UNIQUE INDEX "admitos_money_cashfree_order_unique"
  ON "admitos_money_transactions" ("cashfree_order_id")
  WHERE "cashfree_order_id" IS NOT NULL;

CREATE UNIQUE INDEX "admitos_money_cashfree_payment_unique"
  ON "admitos_money_transactions" ("cashfree_payment_id")
  WHERE "cashfree_payment_id" IS NOT NULL;

CREATE INDEX "admitos_money_cashfree_status_idx"
  ON "admitos_money_transactions" ("status", "updated_at" DESC);
