import { getAuthenticatedIdentity } from "@/lib/auth";
import { getApiRepositories } from "@/services/api-repositories";
import { createApplicationApiHandlers } from "@/services/applications-api";
import { resolveRateLimitedIdentity } from "@/lib/rate-limited-identity";

const handlers = createApplicationApiHandlers({
  authenticate: getAuthenticatedIdentity,
  getRepositories: getApiRepositories,
});

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  const access = await resolveRateLimitedIdentity(request, "mutation");
  if (access.response) return access.response;
  const { id } = await context.params;
  return handlers.PATCH(request, id, access.identity);
}
