import type { MetadataRoute } from "next";
import { sql } from "drizzle-orm";
import { getDatabase } from "@/db/client";
import { universityProfileSlugs } from "@/data/universities/index";

const siteUrl = "https://www.admitos.in";
const staticPaths = [
  "",
  "/universities",
  "/scholarships",
  "/pathways",
  "/budget",
  "/pricing",
  "/terms-and-conditions",
  "/refunds-and-cancellations",
  "/contact-us",
];

type UniversitySitemapRow = {
  slug: string;
  updated_at: Date | string | null;
};

export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const entries = new Map<string, MetadataRoute.Sitemap[number]>();

  for (const path of staticPaths) {
    entries.set(path, { url: new URL(path, siteUrl).toString() });
  }

  for (const slug of universityProfileSlugs) {
    const path = `/universities/${slug}`;
    entries.set(path, { url: new URL(path, siteUrl).toString() });
  }

  // The catalogue is database-backed and substantially larger than the curated
  // profile set. Include every publishable institution so crawlers can discover
  // the full directory, not just the ten hand-curated profiles.
  try {
    const database = getDatabase();
    if (database) {
      const rows = await database.execute(sql`
        SELECT u.slug, u.updated_at
        FROM universities u
        INNER JOIN official_sources s ON s.source_id = u.source_id
        WHERE u.slug IS NOT NULL
          AND u.slug <> ''
          AND u.verification_status <> 'mock'
          AND s.verification_status <> 'mock'
        ORDER BY u.slug
      `) as unknown as UniversitySitemapRow[];

      for (const row of rows) {
        const path = `/universities/${row.slug}`;
        const updated = row.updated_at ? new Date(row.updated_at) : null;
        entries.set(path, {
          url: new URL(path, siteUrl).toString(),
          ...(updated && Number.isFinite(updated.getTime()) ? { lastModified: updated } : {}),
        });
      }
    }
  } catch (error) {
    // Keep the static public sitemap available during a temporary catalogue DB
    // outage; the next hourly revalidation retries the full catalogue query.
    console.error("Could not load the university catalogue for sitemap generation.", error);
  }

  return [...entries.values()];
}
