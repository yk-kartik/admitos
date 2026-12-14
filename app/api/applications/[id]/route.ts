import { getAuthenticatedIdentity } from "@/lib/auth";
import { getApiRepositories } from "@/services/api-repositories";
import { createApplicationApiHandlers } from "@/services/applications-api";
import { enforceRateLimit, rateLimitResponse } from "@/lib/rate-limit";

const handlers = createApplicationApiHandlers({
  authenticate: getAuthenticatedIdentity,
  getRepositories: getApiRepositories,
});

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  const identity = await getAuthenticatedIdentity(request.headers);
  if (identity.status === "authenticated") {
    const result = await enforceRateLimit({ policy: "mutation", request, userId: identity.user.id });
    if (!result.allowed) return rateLimitResponse(result);
  }
  const { id } = await context.params;
  return handlers.PATCH(request, id);
}
