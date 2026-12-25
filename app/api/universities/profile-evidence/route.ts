import { eq } from "drizzle-orm";
import { getDatabase } from "@/db/client";
import { universityResearchReports } from "@/db/schema";

export const dynamic = "force-dynamic";

export async function GET(request: Request): Promise<Response> {
  const id = new URL(request.url).searchParams.get("id")?.trim() ?? "";
  if (!/^I\d+$/.test(id)) return Response.json({ error: "A valid OpenAlex institution ID is required." }, { status: 400 });
  const db = getDatabase();
  if (!db) return Response.json({ error: "University research data is unavailable." }, { status: 503 });
  try {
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
