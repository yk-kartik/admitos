import { NextRequest } from "next/server";
import { GoogleGenAI } from "@google/genai";
import { getAuthenticatedIdentity } from "@/lib/auth";
import { enforceRateLimit, rateLimitResponse } from "@/lib/rate-limit";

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

export async function POST(request: NextRequest): Promise<Response> {
  const identity = await getAuthenticatedIdentity(request.headers);
  if (identity.status === "unavailable") return Response.json({ error: "Authentication is unavailable." }, { status: 503 });
  if (identity.status !== "authenticated") return Response.json({ error: "Sign in to research university information." }, { status: 401 });

  const limit = await enforceRateLimit({ policy: "ai", request, userId: identity.user.id });
  if (!limit.allowed) return rateLimitResponse(limit);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "A valid JSON request is required." }, { status: 400 });
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) return Response.json({ error: "A university record is required." }, { status: 400 });
  const input = body as Record<string, unknown>;
  const name = typeof input.name === "string" ? input.name.trim().slice(0, 180) : "";
  const country = typeof input.country === "string" ? input.country.trim().slice(0, 100) : "";
  const website = typeof input.website === "string" ? input.website.trim().slice(0, 300) : "";
  if (!name) return Response.json({ error: "University name is required." }, { status: 400 });
  if (website && !/^https?:\/\//i.test(website)) return Response.json({ error: "Invalid university website." }, { status: 400 });

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return Response.json({ error: "Google Gemini is not configured. Add GEMINI_API_KEY to the server environment." }, { status: 503 });

  try {
    const client = new GoogleGenAI({ apiKey });
    const model = process.env.GEMINI_MODEL || "gemini-2.5-flash";
    const response = await client.models.generateContent({
      model,
      contents: [
        `Research current undergraduate and postgraduate admissions information for ${name}${country ? ` in ${country}` : ""}.`,
        website ? `Treat this as the institution homepage to prioritize: ${website}` : "",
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

    const text = response.text?.trim();
    if (!text) return Response.json({ error: "Google Search research returned no answer." }, { status: 502 });
    const grounding = (response as unknown as GeminiGroundingResponse).candidates?.[0]?.groundingMetadata;
    const citations = [...new Map((grounding?.groundingChunks ?? [])
      .flatMap((chunk) => chunk.web?.uri ? [[chunk.web.uri, { title: chunk.web.title || chunk.web.uri, url: chunk.web.uri }] as const] : [])
    ).values()];
    const searchSuggestions = (grounding?.webSearchQueries ?? []).slice(0, 5);
    return Response.json({
      data: {
        report: text,
        citations,
        searchSuggestions,
        model,
        generatedAt: new Date().toISOString(),
      },
    }, { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return Response.json({ error: "Google-grounded university research is temporarily unavailable." }, { status: 502 });
  }
}
