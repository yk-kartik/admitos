import { getAuthenticatedIdentity } from "@/lib/auth";
import { getApiRepositories } from "@/services/api-repositories";
import { assessApplication } from "@/services/admissions-ai";
import { createCopilotApiHandlers } from "@/services/copilot-api";
import { enforceRateLimit, rateLimitResponse } from "@/lib/rate-limit";

const handlers = createCopilotApiHandlers({
  authenticate: getAuthenticatedIdentity,
  getRepositories: getApiRepositories,
  assess: assessApplication,
});

export async function GET(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  const identity = await getAuthenticatedIdentity(request.headers);
  if (identity.status === "authenticated") {
    const result = await enforceRateLimit({ policy: "ai", request, userId: identity.user.id });
    if (!result.allowed) return rateLimitResponse(result);
  }
  const { id } = await context.params;
  return handlers.GET(request, id);
}

export async function PUT(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  const identity = await getAuthenticatedIdentity(request.headers);
  if (identity.status === "authenticated") {
    const result = await enforceRateLimit({ policy: "mutation", request, userId: identity.user.id });
    if (!result.allowed) return rateLimitResponse(result);
  }
  const { id } = await context.params;
  return handlers.PUT(request, id);
}
