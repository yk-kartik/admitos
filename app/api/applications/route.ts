import { getAuthenticatedIdentity } from "@/lib/auth";
import { getApiRepositories } from "@/services/api-repositories";
import { createApplicationApiHandlers } from "@/services/applications-api";
import { resolveRateLimitedIdentity } from "@/lib/rate-limited-identity";

const applicationApiHandlers = createApplicationApiHandlers({
  authenticate: getAuthenticatedIdentity,
  getRepositories: getApiRepositories,
});

export function GET(request: Request): Promise<Response> {
  return getAuthenticatedIdentity(request.headers).then((identity) => applicationApiHandlers.GET(request, identity));
}

export async function POST(request: Request): Promise<Response> {
  const access = await resolveRateLimitedIdentity(request, "mutation");
  if (access.response) return access.response;
  return applicationApiHandlers.POST(request, access.identity);
}
