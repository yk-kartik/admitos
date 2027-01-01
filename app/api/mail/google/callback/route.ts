import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { getAuthenticatedIdentity } from "@/lib/auth";
import { fetchWithTimeout } from "@/lib/fetch-with-timeout";
import { getDatabase } from "@/db/client";
import { mailAccounts } from "@/db/schema";
import { exchangeGoogleCode } from "@/lib/google-mail";
import { clearMailStateCookie, verifyMailState } from "@/lib/mail-state";
import { enforceRateLimit, rateLimitResponse } from "@/lib/rate-limit";
import { chargeWorkspaceTokens, refundWorkspaceTokens } from "@/lib/workspace-credits";

export async function GET(request: Request) {
  const identity = await getAuthenticatedIdentity(request.headers);
  const limit = await enforceRateLimit({
    policy: "oauth",
    request,
    userId: identity.status === "authenticated" ? identity.user.id : null,
  });
  if (!limit.allowed) return rateLimitResponse(limit);
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state") ?? undefined;
  const userId = verifyMailState(state, request.headers.get("cookie"));
  const cookie = clearMailStateCookie();
  if (!userId || identity.status !== "authenticated" || identity.user.id !== userId || !code) {
    return new Response(null, { status: 302, headers: { Location: "/mail?error=oauth_state", "Set-Cookie": cookie, "Cache-Control": "no-store" } });
  }
  const db = getDatabase();
  if (!db) return new Response(null, { status: 302, headers: { Location: "/mail?error=database", "Set-Cookie": cookie } });
  let chargeAttempt: string | null = null;
  try {
    const tokens = await exchangeGoogleCode(code);
    const profileResponse = await fetchWithTimeout("https://gmail.googleapis.com/gmail/v1/users/me/profile", { headers: { Authorization: `Bearer ${(await import("@/lib/mail-crypto")).decryptMailSecret(tokens.accessToken)}` }, cache: "no-store" }, 10_000);
    if (!profileResponse.ok) throw new Error("Unable to read the connected Google mailbox.");
    const profile = await profileResponse.json() as { emailAddress?: string };
    if (!profile.emailAddress) throw new Error("Google did not return a mailbox address.");

    const existing = await db.execute(sql`
      SELECT id FROM mail_accounts
      WHERE user_id = ${userId} AND provider = 'google' AND lower(email) = lower(${profile.emailAddress})
      LIMIT 1
    `) as unknown as Array<{ id: string }>;
    if (!existing.length) {
      chargeAttempt = randomUUID();
      const charge = await chargeWorkspaceTokens(
        userId, 1, `mail-connect:${chargeAttempt}`, "Connected a Gmail mailbox in AdmitOS Workforce",
      );
      if (!charge.charged) {
        chargeAttempt = null;
        return new Response(null, { status: 302, headers: { Location: "/mail?error=insufficient_credits", "Set-Cookie": cookie, "Cache-Control": "no-store" } });
      }
    }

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
    if (chargeAttempt) {
      try {
        await refundWorkspaceTokens(userId, 1, `mail-connect-refund:${chargeAttempt}`, "Refunded a Gmail connection that did not complete");
      } catch {
        console.error("Workspace token refund failed after mailbox connection error.");
      }
    }
    return new Response(null, { status: 302, headers: { Location: "/mail?error=oauth_failed", "Set-Cookie": cookie, "Cache-Control": "no-store" } });
  }
}
