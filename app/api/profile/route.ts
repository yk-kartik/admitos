import { getAuthenticatedIdentity } from "@/lib/auth";
import { getApiRepositories } from "@/services/api-repositories";
import { createProfileApiHandlers } from "@/services/profile-api";
import { enforceRateLimit, rateLimitResponse } from "@/lib/rate-limit";
import { awardReferralCompletion } from "@/lib/referrals";

const handlers = createProfileApiHandlers({
  authenticate: getAuthenticatedIdentity,
  getRepositories: getApiRepositories,
  awardReferralCompletion,
});

export function GET(request: Request): Promise<Response> {
  return handlers.GET(request);
}

export async function PUT(request: Request): Promise<Response> {
  const identity = await getAuthenticatedIdentity(request.headers);
  if (identity.status === "authenticated") {
    const result = await enforceRateLimit({ policy: "mutation", request, userId: identity.user.id });
    if (!result.allowed) return rateLimitResponse(result);
  }
  return handlers.PUT(request);
}
