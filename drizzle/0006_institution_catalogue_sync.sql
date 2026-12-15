CREATE TABLE "institution_catalogue_sync" (
  "id" text PRIMARY KEY NOT NULL,
  "cursor" text,
  "total_count" integer NOT NULL DEFAULT 0,
  "imported_count" integer NOT NULL DEFAULT 0,
  "completed" boolean NOT NULL DEFAULT false,
  "initialized" boolean NOT NULL DEFAULT false,
  "last_synced_at" timestamptz,
  "updated_at" timestamptz NOT NULL DEFAULT now()
);

--> statement-breakpoint
CREATE TABLE "institution_catalogue" (
  "openalex_id" text PRIMARY KEY NOT NULL,
  "display_name" text NOT NULL,
  "ror" text,
  "homepage_url" text,
  "country_code" text,
  "country" text,
  "city" text,
  "institution_type" text NOT NULL DEFAULT 'education',
  "works_count" integer,
  "openalex_updated_at" text,
  "last_synced_at" timestamptz NOT NULL DEFAULT now(),
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX "institution_catalogue_name_idx" ON "institution_catalogue" ("display_name");
--> statement-breakpoint
CREATE INDEX "institution_catalogue_country_idx" ON "institution_catalogue" ("country_code");
