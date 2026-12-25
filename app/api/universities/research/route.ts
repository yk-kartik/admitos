import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import { NextRequest } from "next/server";
import { GoogleGenAI } from "@google/genai";
import { getAuthenticatedIdentity } from "@/lib/auth";
import { enforceRateLimit, rateLimitResponse } from "@/lib/rate-limit";
import { getDatabase } from "@/db/client";
import { universityResearchReports } from "@/db/schema";

export const dynamic = "force-dynamic";

type GroundingChunk = { web?: { uri?: string; title?: string } };
type GeminiGroundingResponse = {
  candidates?: Array<{
    groundingMetadata?: {
      groundingChunks?: GroundingChunk[];
      webSearchQueries?: string[];
    };
  }>;
};

const CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function json(data: unknown, status = 200) {
  return Response.json(data, {
    status,
    headers: { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" },
  });
}

function safeHttpUrl(value: string): string | null {
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null;
  } catch {
    return null;
  }
}

export async function POST(request: NextRequest): Promise<Response> {
  const identity = await getAuthenticatedIdentity(request.headers);
  if (identity.status === "unavailable") return json({ error: "Authentication is unavailable." }, 503);
  if (identity.status !== "authenticated") return json({ error: "Sign in to research university information." }, 401);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ error: "A valid JSON request is required." }, 400);
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) return json({ error: "A university record is required." }, 400);
  const input = body as Record<string, unknown>;
  const name = typeof input.name === "string" ? input.name.trim().slice(0, 180) : "";
  const country = typeof input.country === "string" ? input.country.trim().slice(0, 100) : "";
  const websiteInput = typeof input.website === "string" ? input.website.trim().slice(0, 300) : "";
  const website = websiteInput ? safeHttpUrl(websiteInput) : null;
  if (!name) return json({ error: "University name is required." }, 400);
  if (websiteInput && !website) return json({ error: "Invalid university website." }, 400);

  const institutionKey = createHash("sha256")
    .update([name.toLowerCase(), country.toLowerCase(), website ? new URL(website).hostname.toLowerCase() : ""].join("|"))
    .digest("hex");

  let database: ReturnType<typeof getDatabase> = null;
  try { database = getDatabase(); } catch { database = null; }
  if (database) {
    try {
      const [cached] = await database.select().from(universityResearchReports)
        .where(eq(universityResearchReports.institutionKey, institutionKey)).limit(1);
      if (cached && Date.now() - cached.generatedAt.getTime() < CACHE_TTL_MS) {
        return json({
          data: {
            report: cached.report,
            citations: cached.citations,
            searchSuggestions: cached.searchSuggestions,
            model: cached.model,
            generatedAt: cached.generatedAt.toISOString(),
            cached: true,
            persisted: true,
          },
        });
      }
    } catch {
      // If the research cache is not migrated or the DB is unavailable, run live research.
    }
  }

  const limit = await enforceRateLimit({ policy: "ai", request, userId: identity.user.id });
  if (!limit.allowed) return rateLimitResponse(limit);

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return json({ error: "Google Gemini is not configured. Add GEMINI_API_KEY to the server environment." }, 503);

  try {
    const client = new GoogleGenAI({ apiKey });
    const configuredModel = process.env.GEMINI_MODEL?.trim();
    // Gemini 2.5 API access was retired for new projects; use the supported 3.8 Flash model.
    const model = !configuredModel || configuredModel.startsWith("gemini-2.5-") ? "gemini-3.8-flash" : configuredModel;
    const response = await client.models.generateContent({
      model,
      contents: [
        "Research current undergraduate and postgraduate admissions information for " + name + (country ? " in " + country : "") + ".",
        website ? "Treat this as the institution homepage to prioritize: " + website : "",
        "Use Google Search grounding. Prioritize official university pages and official government pages. Summarize: official admissions and application portal links; available programme/subject catalogue; international applicant requirements; English language requirements; application deadlines/intakes; tuition and living-cost pages; scholarships and financial aid; required documents; and contact details.",
        "For each item, distinguish confirmed facts from information not found. Include the relevant academic year when shown. Never guess or infer fees, dates, scores, or eligibility. Explicitly say when a fact could not be verified. Do not treat third-party aggregators as official confirmation.",
        "Return a concise, structured report suitable for a student. Do not ask the student to provide credentials or sensitive account data.",
      ].filter(Boolean).join("\n\n"),
      config: {
        temperature: 0.1,
        maxOutputTokens: 1600,
        tools: [{ googleSearch: {} }],
      },
    });

    const report = response.text?.trim();
    if (!report) return json({ error: "Google Search research returned no answer." }, 502);
    const grounding = (response as unknown as GeminiGroundingResponse).candidates?.[0]?.groundingMetadata;
    const citations = [...new Map((grounding?.groundingChunks ?? [])
      .flatMap((chunk) => {
        const url = chunk.web?.uri ? safeHttpUrl(chunk.web.uri) : null;
        return url ? [[url, { title: (chunk.web?.title || url).slice(0, 300), url }] as const] : [];
      })
    ).values()].slice(0, 30);
    const searchSuggestions = (grounding?.webSearchQueries ?? [])
      .filter((query): query is string => typeof query === "string")
      .map((query) => query.slice(0, 300)).slice(0, 5);
    const generatedAt = new Date();

    let persisted = false;
    if (database) {
      try {
        await database.insert(universityResearchReports).values({
          id: "research-" + institutionKey,
          institutionKey,
          universityName: name,
          country: country || null,
          website,
          report: report.slice(0, 24000),
          citations,
          searchSuggestions,
          model,
          generatedAt,
          updatedAt: generatedAt,
        }).onConflictDoUpdate({
          target: universityResearchReports.institutionKey,
          set: {
            universityName: name,
            country: country || null,
            website,
            report: report.slice(0, 24000),
            citations,
            searchSuggestions,
            model,
            generatedAt,
            updatedAt: generatedAt,
          },
        });
        persisted = true;
      } catch {
        persisted = false;
      }
    }

    return json({
      data: {
        report,
        citations,
        searchSuggestions,
        model,
        generatedAt: generatedAt.toISOString(),
        cached: false,
        persisted,
      },
    });
  } catch (error) {
    const candidate = error && typeof error === "object" ? error as { name?: unknown; message?: unknown; status?: unknown; code?: unknown } : {};
    const errorName = typeof candidate.name === "string" ? candidate.name.slice(0, 100) : "UnknownError";
    const errorMessage = typeof candidate.message === "string"
      ? candidate.message.replace(/AIza[0-9A-Za-z_-]{20,}/g, "[redacted]").slice(0, 500)
      : "No provider message";
    const status = typeof candidate.status === "number" ? candidate.status : undefined;
    const code = typeof candidate.code === "string" ? candidate.code.slice(0, 80) : undefined;
    console.error("[university-research] Gemini request failed", { model, errorName, status, code, message: errorMessage });
    if (status === 429) {
      return json({ error: "Google AI research has reached its current usage limit. Please try again later." }, 429);
    }
    if (status === 401 || status === 403) {
      return json({ error: "Google AI research is not authorised. The service configuration needs attention." }, 503);
    }
    return json({ error: "Google AI research could not complete this request. Please try again shortly." }, 502);
  }
}
