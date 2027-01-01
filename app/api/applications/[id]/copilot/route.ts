import { getAuthenticatedIdentity } from "@/lib/auth";
import { getApiRepositories } from "@/services/api-repositories";
import { assessApplication } from "@/services/admissions-ai";
import { createCopilotApiHandlers } from "@/services/copilot-api";
import { resolveRateLimitedIdentity } from "@/lib/rate-limited-identity";

const handlers = createCopilotApiHandlers({
  authenticate: getAuthenticatedIdentity,
  getRepositories: getApiRepositories,
  assess: assessApplication,
});

export async function GET(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  const access = await resolveRateLimitedIdentity(request, "ai");
  if (access.response) return access.response;
  const { id } = await context.params;
  return handlers.GET(request, id, access.identity);
}

export async function PUT(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  const access = await resolveRateLimitedIdentity(request, "mutation");
  if (access.response) return access.response;
  const { id } = await context.params;
  return handlers.PUT(request, id, access.identity);
}
