CREATE TABLE "institution_catalogue_sync" (
  "id" text PRIMARY KEY NOT NULL,
  "cursor" text,
  "total_count" integer NOT NULL DEFAULT 0,
  "imported_count" integer NOT NULL DEFAULT 0,
  "completed" boolean NOT NULL DEFAULT false,
  "last_synced_at" timestamptz,
  "updated_at" timestamptz NOT NULL DEFAULT now()
);
