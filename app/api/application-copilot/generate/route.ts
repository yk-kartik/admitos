import { NextRequest } from "next/server";
import { getAuthenticatedIdentity } from "@/lib/auth";
import { enforceRateLimit, rateLimitResponse } from "@/lib/rate-limit";
import { getApiRepositories } from "@/services/api-repositories";
import { collectApplicationAnswerFacts } from "@/services/application-copilot";
import { createGeminiGenerativeModel, GeminiConfigurationError, GeminiProviderError, GeminiTimeoutError } from "@/services/gemini-provider";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest): Promise<Response> {
  const identity = await getAuthenticatedIdentity(request.headers);
  if (identity.status === "unavailable") return Response.json({ error: "Authentication is unavailable." }, { status: 503 });
  if (identity.status !== "authenticated") return Response.json({ error: "Sign in to draft application answers." }, { status: 401 });

  const limit = await enforceRateLimit({ policy: "ai", request, userId: identity.user.id });
  if (!limit.allowed) return rateLimitResponse(limit);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "A valid JSON request is required." }, { status: 400 });
  }
  if (!body || typeof body !== "object" || Array.isArray(body) || typeof (body as Record<string, unknown>).prompt !== "string") {
    return Response.json({ error: "Enter a writing prompt." }, { status: 400 });
  }
  const prompt = ((body as Record<string, unknown>).prompt as string).trim();
  if (!prompt || prompt.length > 3000) return Response.json({ error: "The prompt must be 1–3,000 characters." }, { status: 400 });

  try {
    const repositories = await getApiRepositories();
    if (repositories.dataSource !== "DATABASE") {
      return Response.json({ error: "Application writing needs a saved student profile and connected database." }, { status: 503 });
    }
    const profile = await repositories.profileRepository.getForUser(identity.user.id);
    if (!profile) return Response.json({ error: "Create your student profile before drafting an application answer." }, { status: 404 });

    const facts = collectApplicationAnswerFacts(profile, prompt);
    const generation = await createGeminiGenerativeModel().generate({
      task: "personal_statement",
      prompt: "Create an editable draft that answers the student's writing prompt. Use only relevant supplied facts. Do not invent missing information.",
      context: { allowedFacts: facts.map((fact) => fact.value) },
    });
    const value = generation.text.trim();
    if (!value) return Response.json({ error: "Google Gemini returned an empty draft." }, { status: 502 });

    const draft = {
      id: `gemini-${Date.now()}`,
      label: "Written answer",
      category: "writtenResponses" as const,
      prompt,
      value,
      status: "AI_DRAFT" as const,
      reviewState: "REVIEW_REQUIRED" as const,
      reviewLabel: "AI DRAFT — REVIEW REQUIRED" as const,
      provenance: facts.map((fact) => fact.provenance),
    };
    return Response.json({ data: { draft, model: generation.modelLabel, generatedAt: generation.generatedAt } }, {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    if (error instanceof GeminiConfigurationError) return Response.json({ error: "Google Gemini is not configured. Add GEMINI_API_KEY to the server environment." }, { status: 503 });
    if (error instanceof GeminiTimeoutError) return Response.json({ error: "Google Gemini timed out. Try again." }, { status: 504 });
    if (error instanceof GeminiProviderError) return Response.json({ error: "Google Gemini is temporarily unavailable." }, { status: 502 });
    return Response.json({ error: "The application answer could not be generated." }, { status: 503 });
  }
}
