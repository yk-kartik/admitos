import { getAuthenticatedIdentity } from "@/lib/auth";
import { createMailState, mailStateCookie } from "@/lib/mail-state";
import { gmailAuthorizationUrl, gmailOAuthConfigured } from "@/lib/google-mail";
import { enforceRateLimit, rateLimitResponse } from "@/lib/rate-limit";

export async function GET(request: Request) {
  const identity = await getAuthenticatedIdentity(request.headers);
  if (identity.status !== "authenticated") return Response.json({ error: "Sign in to connect a mailbox." }, { status: identity.status === "unavailable" ? 503 : 401 });
  const limit = await enforceRateLimit({ policy: "oauth", request, userId: identity.user.id });
  if (!limit.allowed) return rateLimitResponse(limit);
  if (!gmailOAuthConfigured()) return Response.json({ error: "Gmail OAuth is not configured. Set GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET and NEXT_PUBLIC_APP_URL." }, { status: 503 });
  const state = createMailState(identity.user.id);
  return new Response(null, { status: 302, headers: { Location: gmailAuthorizationUrl(state.value), "Set-Cookie": mailStateCookie(state.value), "Cache-Control": "no-store" } });
}
