import { getAuthenticatedIdentity } from "@/lib/auth";
import { enforceRateLimit, rateLimitResponse, type RateLimitPolicy } from "@/lib/rate-limit";

type AuthenticatedIdentity = Awaited<ReturnType<typeof getAuthenticatedIdentity>>;

export async function resolveRateLimitedIdentity(
  request: Request,
  policy: RateLimitPolicy,
): Promise<{ identity: AuthenticatedIdentity; response?: never } | { identity?: never; response: Response }> {
  const ipLimit = await enforceRateLimit({ policy, request });
  if (!ipLimit.allowed) return { response: rateLimitResponse(ipLimit) };

  const identity = await getAuthenticatedIdentity(request.headers);
  if (identity.status === "authenticated") {
    const userLimit = await enforceRateLimit({
      policy,
      request,
      userId: identity.user.id,
      includeIp: false,
    });
    if (!userLimit.allowed) return { response: rateLimitResponse(userLimit) };
  }

  return { identity };
}
