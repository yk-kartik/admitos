import { eq, sql } from "drizzle-orm";
import { getDatabase } from "@/db/client";
import { universityResearchReports } from "@/db/schema";

export const dynamic = "force-dynamic";

export async function GET(request: Request): Promise<Response> {
  const rawId = new URL(request.url).searchParams.get("id")?.trim() ?? "";
  const id = rawId.startsWith("https://openalex.org/") ? rawId.slice("https://openalex.org/".length) : rawId;
  if (!/^I\d+$/.test(id)) return Response.json({ error: "A valid OpenAlex institution ID is required." }, { status: 400 });
  const db = getDatabase();
  if (!db) return Response.json({ error: "University research data is unavailable." }, { status: 503 });
  try {
    let globalProfile: { data: { title?: string; snippet?: string; sourceUrl?: string; sections?: Array<{ topic: string; title: string; snippet: string; sourceUrl: string }> }; updated_at: Date | string } | undefined;
    try {
      const enriched = await db.execute(sql`
        SELECT data, updated_at FROM institution_profile_enrichment WHERE institution_key = ${id} LIMIT 1
      `) as unknown as Array<{ data: { title?: string; snippet?: string; sourceUrl?: string; sections?: Array<{ topic: string; title: string; snippet: string; sourceUrl: string }> }; updated_at: Date | string }>;
      globalProfile = enriched[0];
    } catch {
      // The first scheduled enrichment run creates the queue table; use legacy research evidence until then.
    }
    if (globalProfile?.data?.snippet && globalProfile.data.sourceUrl) {
      return Response.json({ data: {
        title: globalProfile.data.title ?? "Official university homepage",
        snippet: globalProfile.data.snippet,
        sourceUrl: globalProfile.data.sourceUrl,
        sections: globalProfile.data.sections ?? [],
        capturedAt: globalProfile.updated_at instanceof Date ? globalProfile.updated_at.toISOString() : String(globalProfile.updated_at),
        verificationStatus: "unverified",
      } }, { headers: { "Cache-Control": "no-store" } });
    }
    const [row] = await db.select({
      report: universityResearchReports.report,
      citations: universityResearchReports.citations,
      generatedAt: universityResearchReports.generatedAt,
    }).from(universityResearchReports).where(eq(universityResearchReports.institutionKey, id)).limit(1);
    if (!row) return Response.json({ data: null }, { status: 404, headers: { "Cache-Control": "no-store" } });
    const parsed = JSON.parse(row.report) as { title?: string; snippet?: string; sourceUrl?: string; verificationStatus?: string };
    if (!parsed.snippet || !parsed.sourceUrl) return Response.json({ data: null }, { status: 404 });
    return Response.json({
      data: {
        title: parsed.title ?? "Official university homepage",
        snippet: parsed.snippet,
        sourceUrl: parsed.sourceUrl,
        capturedAt: row.generatedAt instanceof Date ? row.generatedAt.toISOString() : String(row.generatedAt),
        verificationStatus: "unverified",
      },
    }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ error: "University source evidence could not be loaded." }, { status: 503 });
  }
}
