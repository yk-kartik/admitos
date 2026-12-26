import { sql } from "drizzle-orm";
import { getDatabase } from "@/db/client";
import { getOrSetCache } from "@/lib/cache";

export const dynamic = "force-dynamic";

type CourseRow = {
  title: string;
  source_url: string;
  description: string | null;
  qualification: string | null;
  duration: string | null;
  study_level: string;
  metadata: Record<string, unknown> | null;
  last_seen_at: Date | string;
};

export async function GET(request: Request): Promise<Response> {
  const params = new URL(request.url).searchParams;
  const rawId = params.get("id")?.trim() ?? "";
  const id = rawId.startsWith("https://openalex.org/") ? rawId.slice("https://openalex.org/".length) : rawId;
  if (!/^I\d+$/.test(id)) return Response.json({ error: "A valid OpenAlex institution ID is required." }, { status: 400 });

  const rawLimit = Number(params.get("limit") ?? 50);
  const limit = Number.isInteger(rawLimit) ? Math.min(100, Math.max(1, rawLimit)) : 50;
  const rawCursor = params.get("cursor") ?? "0";
  if (!/^\d{1,9}$/.test(rawCursor)) return Response.json({ error: "Invalid course pagination cursor." }, { status: 400 });
  const offset = Math.min(100_000_000, Number(rawCursor));

  const db = getDatabase();
  if (!db) return Response.json({ error: "University course data is temporarily unavailable." }, { status: 503, headers: { "Cache-Control": "no-store" } });
  try {
    const { value: rows, cacheHit } = await getOrSetCache<CourseRow[]>(
      "admitos:global-courses:" + id + ":" + offset + ":" + limit,
      300,
      async () => await db.execute(sql`
        SELECT title, source_url, description, qualification, duration, study_level, metadata, last_seen_at
        FROM institution_course_catalogue_records
        WHERE institution_key = ${id}
        ORDER BY CASE study_level WHEN 'undergraduate' THEN 1 WHEN 'postgraduate' THEN 2 ELSE 3 END, title
        LIMIT ${limit + 1} OFFSET ${offset}
      `) as unknown as CourseRow[],
    );
    const hasMore = rows.length > limit;
    const page = rows.slice(0, limit);
    return Response.json({
      data: page.map((row) => ({
        title: row.title,
        sourceUrl: row.source_url,
        description: row.description,
        qualification: row.qualification,
        duration: row.duration,
        studyLevel: row.study_level,
        metadata: row.metadata,
        lastSeenAt: row.last_seen_at instanceof Date ? row.last_seen_at.toISOString() : String(row.last_seen_at),
      })),
      pagination: {
        limit,
        nextCursor: hasMore ? String(offset + limit) : null,
        hasMore,
      },
      cache: cacheHit ? "HIT" : "MISS",
    }, { headers: { "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600" } });
  } catch {
    return Response.json({ error: "Could not load university courses right now." }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
