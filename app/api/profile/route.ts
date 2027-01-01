import { getAuthenticatedIdentity } from "@/lib/auth";
import { getApiRepositories } from "@/services/api-repositories";
import { createProfileApiHandlers } from "@/services/profile-api";
import { resolveRateLimitedIdentity } from "@/lib/rate-limited-identity";
import { awardReferralCompletion } from "@/lib/referrals";

const handlers = createProfileApiHandlers({
  authenticate: getAuthenticatedIdentity,
  getRepositories: getApiRepositories,
  awardReferralCompletion,
});

export function GET(request: Request): Promise<Response> {
  return getAuthenticatedIdentity(request.headers).then((identity) => handlers.GET(request, identity));
}

export async function PUT(request: Request): Promise<Response> {
  const access = await resolveRateLimitedIdentity(request, "mutation");
  if (access.response) return access.response;
  return handlers.PUT(request, access.identity);
}
