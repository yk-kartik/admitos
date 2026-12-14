import { getAuthenticatedIdentity } from "@/lib/auth";
import { getApiRepositories } from "@/services/api-repositories";
import { createAdvisorApiHandlers } from "@/services/advisor-api";
import { createGeminiGenerativeModel } from "@/services/gemini-provider";
import { enforceRateLimit, rateLimitResponse } from "@/lib/rate-limit";

const handlers = createAdvisorApiHandlers({
  authenticate: getAuthenticatedIdentity,
  getRepositories: getApiRepositories,
  generativeModel: createGeminiGenerativeModel(),
});

export async function POST(request: Request): Promise<Response> {
  const identity = await getAuthenticatedIdentity(request.headers);
  if (identity.status !== "authenticated") {
    return handlers.POST(request);
  }
  const result = await enforceRateLimit({ policy: "ai", request, userId: identity.user.id });
  if (!result.allowed) return rateLimitResponse(result);
  return handlers.POST(request);
}
