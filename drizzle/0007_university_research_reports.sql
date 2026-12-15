CREATE TABLE "university_research_reports" (
  "id" text PRIMARY KEY NOT NULL,
  "institution_key" text NOT NULL,
  "university_name" text NOT NULL,
  "country" text,
  "website" text,
  "report" text NOT NULL,
  "citations" jsonb NOT NULL DEFAULT '[]'::jsonb,
  "search_suggestions" jsonb NOT NULL DEFAULT '[]'::jsonb,
  "model" text NOT NULL,
  "generated_at" timestamptz NOT NULL,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE UNIQUE INDEX "university_research_reports_institution_key_idx" ON "university_research_reports" ("institution_key");
--> statement-breakpoint
CREATE INDEX "university_research_reports_generated_idx" ON "university_research_reports" ("generated_at");
