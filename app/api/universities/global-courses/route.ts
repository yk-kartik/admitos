import { sql } from "drizzle-orm";
import { getDatabase } from "@/db/client";

export const dynamic = "force-dynamic";

export async function GET(request: Request): Promise<Response> {
  const rawId = new URL(request.url).searchParams.get("id")?.trim() ?? "";
  const id = rawId.startsWith("https://openalex.org/") ? rawId.slice("https://openalex.org/".length) : rawId;
  if (!/^I\d+$/.test(id)) return Response.json({ error: "A valid OpenAlex institution ID is required." }, { status: 400 });
  const db = getDatabase();
  if (!db) return Response.json({ data: [] }, { headers: { "Cache-Control": "no-store" } });
  try {
    const rows = await db.execute(sql`
      SELECT title, source_url, description, qualification, duration, study_level, metadata, last_seen_at
      FROM institution_course_catalogue_records
      WHERE institution_key = ${id}
      ORDER BY CASE study_level WHEN 'undergraduate' THEN 1 WHEN 'postgraduate' THEN 2 ELSE 3 END, title
      LIMIT 250
    `) as unknown as Array<{ title: string; source_url: string; description: string | null; qualification: string | null; duration: string | null; study_level: string; metadata: Record<string, unknown> | null; last_seen_at: Date | string }>;
    return Response.json({ data: rows.map((row) => ({ title: row.title, sourceUrl: row.source_url, description: row.description, qualification: row.qualification, duration: row.duration, studyLevel: row.study_level, metadata: row.metadata, lastSeenAt: row.last_seen_at instanceof Date ? row.last_seen_at.toISOString() : String(row.last_seen_at) })) }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ data: [] }, { headers: { "Cache-Control": "no-store" } });
  }
}