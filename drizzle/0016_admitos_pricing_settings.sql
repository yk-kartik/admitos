CREATE TABLE IF NOT EXISTS "admitos_pricing_settings" (
  "id" text PRIMARY KEY NOT NULL DEFAULT 'default',
  "config" jsonb NOT NULL,
  "updated_by" text REFERENCES "auth_user"("id") ON DELETE SET NULL,
  "updated_at" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "admitos_pricing_settings_singleton_check" CHECK ("id" = 'default')
);
