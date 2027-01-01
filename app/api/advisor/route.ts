import { getAuthenticatedIdentity } from "@/lib/auth";
import { getApiRepositories } from "@/services/api-repositories";
import { createAdvisorApiHandlers } from "@/services/advisor-api";
import { createGeminiGenerativeModel } from "@/services/gemini-provider";
import { resolveRateLimitedIdentity } from "@/lib/rate-limited-identity";

const handlers = createAdvisorApiHandlers({
  authenticate: getAuthenticatedIdentity,
  getRepositories: getApiRepositories,
  generativeModel: createGeminiGenerativeModel(),
});

export async function POST(request: Request): Promise<Response> {
  const access = await resolveRateLimitedIdentity(request, "ai");
  if (access.response) return access.response;
  return handlers.POST(request, access.identity);
}
