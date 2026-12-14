import { randomUUID } from "node:crypto";
import { getAuthenticatedIdentity } from "@/lib/auth";
import { getDatabase } from "@/db/client";
import { mailAccounts } from "@/db/schema";
import { exchangeGoogleCode } from "@/lib/google-mail";
import { clearMailStateCookie, verifyMailState } from "@/lib/mail-state";
import { enforceRateLimit } from "@/lib/rate-limit";

export async function GET(request: Request) {
  const limit = await enforceRateLimit({ policy: "oauth", request });
  if (!limit.allowed) return new Response(null, { status: 429, headers: { "Location": "/mail?error=rate_limited", "Retry-After": String(Math.max(1, Math.ceil((limit.reset - Date.now()) / 1000))), "Cache-Control": "no-store" } });
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state") ?? undefined;
  const userId = verifyMailState(state, request.headers.get("cookie"));
  const identity = await getAuthenticatedIdentity(request.headers);
  const cookie = clearMailStateCookie();
  if (identity.status === "authenticated" && userId === identity.user.id) {
    const accountLimit = await enforceRateLimit({ policy: "oauth", request, userId: identity.user.id });
    if (!accountLimit.allowed) return new Response(null, { status: 302, headers: { Location: "/mail?error=rate_limited", "Set-Cookie": cookie, "Retry-After": String(Math.max(1, Math.ceil((accountLimit.reset - Date.now()) / 1000))), "Cache-Control": "no-store" } });
  }
  if (!userId || identity.status !== "authenticated" || identity.user.id !== userId || !code) {
    return new Response(null, { status: 302, headers: { Location: "/mail?error=oauth_state", "Set-Cookie": cookie, "Cache-Control": "no-store" } });
  }
  const db = getDatabase();
  if (!db) return new Response(null, { status: 302, headers: { Location: "/mail?error=database", "Set-Cookie": cookie } });
  try {
    const tokens = await exchangeGoogleCode(code);
    const profileResponse = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/profile", { headers: { Authorization: `Bearer ${(await import("@/lib/mail-crypto")).decryptMailSecret(tokens.accessToken)}` }, cache: "no-store" });
    if (!profileResponse.ok) throw new Error("Unable to read the connected Google mailbox.");
    const profile = await profileResponse.json() as { emailAddress?: string };
    if (!profile.emailAddress) throw new Error("Google did not return a mailbox address.");
    await db.insert(mailAccounts).values({
      id: randomUUID(), userId, provider: "google", email: profile.emailAddress,
      accessTokenCiphertext: tokens.accessToken, refreshTokenCiphertext: tokens.refreshToken,
      tokenExpiresAt: tokens.expiresAt, scope: tokens.scope, status: "connected",
    }).onConflictDoUpdate({
      target: [mailAccounts.userId, mailAccounts.provider, mailAccounts.email],
      set: { accessTokenCiphertext: tokens.accessToken, refreshTokenCiphertext: tokens.refreshToken ?? undefined, tokenExpiresAt: tokens.expiresAt, scope: tokens.scope, status: "connected", updatedAt: new Date() },
    });
    return new Response(null, { status: 302, headers: { Location: "/mail?connected=1", "Set-Cookie": cookie, "Cache-Control": "no-store" } });
  } catch {
    return new Response(null, { status: 302, headers: { Location: "/mail?error=oauth_failed", "Set-Cookie": cookie, "Cache-Control": "no-store" } });
  }
}
