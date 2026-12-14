import { getAuthenticatedIdentity } from "@/lib/auth";
import { getApiRepositories } from "@/services/api-repositories";
import { createApplicationApiHandlers } from "@/services/applications-api";
import { enforceRateLimit, rateLimitResponse } from "@/lib/rate-limit";

const applicationApiHandlers = createApplicationApiHandlers({
  authenticate: getAuthenticatedIdentity,
  getRepositories: getApiRepositories,
});

export function GET(request: Request): Promise<Response> {
  return applicationApiHandlers.GET(request);
}

export async function POST(request: Request): Promise<Response> {
  const identity = await getAuthenticatedIdentity(request.headers);
  if (identity.status === "authenticated") {
    const result = await enforceRateLimit({ policy: "mutation", request, userId: identity.user.id });
    if (!result.allowed) return rateLimitResponse(result);
  }
  return applicationApiHandlers.POST(request);
}
